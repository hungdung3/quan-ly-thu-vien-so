"""Tải bài báo arXiv về thư mục dữ liệu, mỗi chủ đề một thư mục con.

Cách dùng: python arxiv_download.py D:\\data --per-topic 10
Tuân thủ điều khoản arXiv: một yêu cầu mỗi ba giây, một kết nối.
Chạy lại nhiều lần được: file đã tải sẽ được bỏ qua.
"""
import argparse
import csv
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

# Tên chủ đề phải trùng từng chữ với CATEGORIES trong analyze.py
# (truy vấn arXiv, các mã chuyên ngành chính được chấp nhận hoặc None)
TOPICS = {
    "Trí tuệ nhân tạo": ("cat:cs.AI OR cat:cs.LG", {"cs.AI", "cs.LG"}),
    "Cơ sở dữ liệu": ("cat:cs.DB", {"cs.DB"}),
    "Mạng máy tính": ("cat:cs.NI", {"cs.NI"}),
    "Công nghệ phần mềm": ("cat:cs.SE", {"cs.SE"}),
    "An toàn thông tin": ("cat:cs.CR", {"cs.CR"}),
    # arXiv không có mã riêng cho web, nên tìm theo từ khóa trong tóm tắt
    "Lập trình Web": ('ti:"web application" OR ti:"web framework" OR ti:"web development" OR ti:"JavaScript" OR ti:"web browser"', None),}

API = "https://export.arxiv.org/api/query"
NS = {"a": "http://www.w3.org/2005/Atom", "x": "http://arxiv.org/schemas/atom"}
HEADERS = {"User-Agent": "thu-vien-so-datn (do an tot nghiep, lien he: sinh vien)"}
DELAY = 3.2  # lớn hơn 3 giây để chắc chắn không vi phạm
last_request = 0.0


def fetch(url):
    """Tải một URL, luôn cách lần trước ít nhất DELAY giây."""
    global last_request
    for attempt in range(2):
        time.sleep(max(0, last_request + DELAY - time.time()))
        last_request = time.time()
        try:
            request = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(request, timeout=90) as response:
                return response.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 503) and attempt == 0:
                print("  arXiv yêu cầu chờ, nghỉ 30 giây...")
                time.sleep(30)
                continue
            raise


def parse_feed(xml_bytes):
    papers = []
    for entry in ET.fromstring(xml_bytes).findall("a:entry", NS):
        abs_url = entry.findtext("a:id", "", NS).strip()
        title = " ".join(entry.findtext("a:title", "", NS).split())
        primary = entry.find("x:primary_category", NS)
        pdf = next((l.get("href") for l in entry.findall("a:link", NS)
                    if l.get("title") == "pdf"), abs_url.replace("/abs/", "/pdf/"))
        if "/abs/" not in abs_url or not title:
            continue  # arXiv trả về một entry lỗi khi truy vấn sai
        papers.append({
            "id": abs_url.split("/abs/")[1],
            "title": title,
            "primary": primary.get("term") if primary is not None else "",
            "pdf": re.sub(r"^https?://arxiv\.org", "https://export.arxiv.org", pdf),
            "abs": abs_url,
        })
    return papers


def file_name(paper):
    title = re.sub(r"[^\w\s\-]", " ", paper["title"])
    title = " ".join(title.split())[:100]
    return f"{title}_{paper['id'].replace('/', '-')}.pdf"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder")
    parser.add_argument("--per-topic", type=int, default=10)
    args = parser.parse_args()

    root = Path(args.folder)
    root.mkdir(parents=True, exist_ok=True)
    manifest = root / "manifest.csv"
    seen = set()
    if manifest.exists():
        with open(manifest, encoding="utf-8-sig", newline="") as f:
            seen = {row["id"] for row in csv.DictReader(f)}
    new_file = not manifest.exists()

    with open(manifest, "a", encoding="utf-8-sig", newline="") as f:
        out = csv.writer(f)
        if new_file:
            out.writerow(["topic", "id", "title", "abs_url", "file"])
        for topic, (query, allowed) in TOPICS.items():
            folder = root / topic
            folder.mkdir(exist_ok=True)
            have = sum(1 for _ in folder.glob("*.pdf"))
            print(f"\n[{topic}] đã có {have}/{args.per_topic}")
            start = 0
            while have < args.per_topic and start < 600:
                params = urllib.parse.urlencode({
                    "search_query": query, "start": start, "max_results": 50,
                    "sortBy": "submittedDate", "sortOrder": "descending"})
                try:
                    papers = parse_feed(fetch(f"{API}?{params}"))
                except Exception as e:
                    print("  Lỗi khi tìm bài:", e)
                    break
                if not papers:
                    break
                start += 50
                for paper in papers:
                    if have >= args.per_topic:
                        break
                    # Chỉ nhận bài có chuyên ngành chính đúng chủ đề, và mỗi bài một chủ đề
                    if paper["id"] in seen or (allowed and paper["primary"] not in allowed):
                        continue
                    target = folder / file_name(paper)
                    try:
                        data = fetch(paper["pdf"])
                    except Exception as e:
                        print(f"  Lỗi tải {paper['id']}: {e}")
                        continue
                    if not data.startswith(b"%PDF"):
                        print(f"  Bỏ qua {paper['id']}: không phải PDF")
                        continue
                    target.write_bytes(data)
                    out.writerow([topic, paper["id"], paper["title"], paper["abs"], target.name])
                    f.flush()
                    seen.add(paper["id"])
                    have += 1
                    print(f"  OK {have}/{args.per_topic} {paper['id']}")
    print("\nXong. Danh sách nguồn nằm trong manifest.csv")


if __name__ == "__main__":
    main()