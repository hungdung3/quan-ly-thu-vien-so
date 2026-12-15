"""Nhập hàng loạt tài liệu: python import_folder.py <thư mục dữ liệu>

Mỗi thư mục con là một chủ đề (nhãn), bên trong là các file PDF hoặc DOCX:
  data/Trí tuệ nhân tạo/bai1.pdf
  data/Cơ sở dữ liệu/giaotrinh.docx
"""
import shutil
import sys
import uuid
from pathlib import Path

from main import UPLOAD_DIR, connect, index_document


def main():
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        sys.exit("Cách dùng: python import_folder.py <thư mục dữ liệu>")
    root = Path(sys.argv[1])
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    with connect() as conn:
        admin = conn.execute(
            "SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").fetchone()
    admin_id = admin[0] if admin else None

    done = skipped = failed = 0
    for folder in sorted(p for p in root.iterdir() if p.is_dir()):
        for path in sorted(folder.iterdir()):
            if path.suffix.lower() not in (".pdf", ".docx"):
                continue
            stored = UPLOAD_DIR / (str(uuid.uuid4()) + path.suffix.lower())
            try:
                # Một giao dịch cho mỗi file: lỗi thì không để lại dữ liệu dở dang
                with connect() as conn:
                    if conn.execute("SELECT 1 FROM documents WHERE original_name = %s",
                                    (path.name,)).fetchone():
                        skipped += 1
                        continue
                    shutil.copy(path, stored)
                    category_id = conn.execute(
                        """INSERT INTO categories (name) VALUES (%s)
                           ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id""",
                        (folder.name,)).fetchone()[0]
                    doc_id = conn.execute(
                        """INSERT INTO documents (title, category_id, file_name, original_name, uploaded_by)
                           VALUES (%s, %s, %s, %s, %s) RETURNING id""",
                        (path.stem.replace("_", " ").replace("-", " ").strip(),
                         category_id, stored.name, path.name, admin_id)).fetchone()[0]
                    chunks = index_document(conn, doc_id)
                done += 1
                print(f"OK  [{folder.name}] {path.name} ({chunks} đoạn)")
            except Exception as e:
                stored.unlink(missing_ok=True)
                failed += 1
                print(f"LỖI {path.name}: {e}")

    print(f"\nXong: {done} thành công, {skipped} đã có sẵn, {failed} lỗi")


if __name__ == "__main__":
    main()