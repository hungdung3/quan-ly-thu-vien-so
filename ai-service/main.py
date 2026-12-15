import os
from pathlib import Path

import psycopg
from docx import Document
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pgvector.psycopg import register_vector
from pydantic import BaseModel
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer

from analyze import analyze
from recommend import for_you, similar

load_dotenv()
UPLOAD_DIR = Path(__file__).parent.parent / "backend" / "uploads"
# Mô hình đa ngôn ngữ (có tiếng Việt, tiếng Anh), vector 384 chiều
model = SentenceTransformer("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
app = FastAPI()


def connect():
    conn = psycopg.connect(os.environ["DATABASE_URL"])
    register_vector(conn)
    return conn


def extract_text(path: Path) -> str:
    if path.suffix.lower() == ".pdf":
        text = " ".join(page.extract_text() or "" for page in PdfReader(path).pages)
    else:
        doc = Document(path)
        parts = [p.text for p in doc.paragraphs]
        parts += [c.text for t in doc.tables for r in t.rows for c in r.cells]
        text = " ".join(parts)
    return text.replace("\x00", "")


def split_chunks(text: str, size=80, overlap=20):
    words = text.split()
    return [" ".join(words[i:i + size]) for i in range(0, len(words), size - overlap)]


def index_document(conn, document_id: int) -> int:
    row = conn.execute("SELECT title, file_name FROM documents WHERE id = %s", (document_id,)).fetchone()
    if not row:
        return 0
    title, file_name = row
    # File scan không có chữ thì vẫn tìm được theo tên tài liệu
    chunks = split_chunks(extract_text(UPLOAD_DIR / file_name)) or [title]
    vectors = model.encode([f"{title}. {c}" for c in chunks], normalize_embeddings=True)
    conn.execute("DELETE FROM chunks WHERE document_id = %s", (document_id,))
    for content, vector in zip(chunks, vectors):
        conn.execute("INSERT INTO chunks (document_id, content, embedding) VALUES (%s, %s, %s)",
                     (document_id, content, vector))
    return len(chunks)


class SearchRequest(BaseModel):
    query: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/index/{document_id}")
def index_one(document_id: int):
    with connect() as conn:
        return {"chunks": index_document(conn, document_id)}


@app.post("/analyze/{document_id}")
def analyze_one(document_id: int):
    with connect() as conn:
        row = conn.execute("SELECT file_name FROM documents WHERE id = %s", (document_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Không tìm thấy tài liệu")
    return analyze(model, extract_text(UPLOAD_DIR / row[0]))


@app.get("/recommend/{user_id}")
def recommend(user_id: int):
    with connect() as conn:
        return {"ids": for_you(conn, model, user_id)}


@app.get("/similar/{document_id}")
def similar_docs(document_id: int):
    with connect() as conn:
        return {"ids": similar(conn, document_id)}


@app.post("/reindex")
def reindex():
    with connect() as conn:
        ids = [r[0] for r in conn.execute("SELECT id FROM documents").fetchall()]
    result = {}
    for i in ids:
        try:
            with connect() as conn:
                result[i] = index_document(conn, i)
        except Exception as e:
            result[i] = f"Lỗi: {e}"
    return result


# Tìm kiếm lai: ghép hạng ngữ nghĩa và hạng từ khóa (Reciprocal Rank Fusion)
SEARCH_SQL = """
WITH sem AS (
  SELECT document_id AS id, 1 - MIN(embedding <=> %(v)s) AS similarity,
         ROW_NUMBER() OVER (ORDER BY MIN(embedding <=> %(v)s)) AS pos
  FROM chunks GROUP BY document_id
), kw AS (
  SELECT d.id, ROW_NUMBER() OVER (ORDER BY MAX(ts_rank(
           to_tsvector('simple', d.title || ' ' || COALESCE(c.content, '')),
           plainto_tsquery('simple', %(q)s))) DESC) AS pos
  FROM documents d LEFT JOIN chunks c ON c.document_id = d.id
  WHERE to_tsvector('simple', d.title || ' ' || COALESCE(c.content, ''))
        @@ plainto_tsquery('simple', %(q)s)
  GROUP BY d.id
)
SELECT d.id, COALESCE(1.0 / (60 + sem.pos), 0) + COALESCE(1.0 / (60 + kw.pos), 0) AS score
FROM documents d
LEFT JOIN sem ON sem.id = d.id
LEFT JOIN kw ON kw.id = d.id
WHERE sem.similarity >= 0.4 OR kw.id IS NOT NULL
ORDER BY score DESC LIMIT 10
"""


@app.post("/search")
def search(body: SearchRequest):
    vector = model.encode(body.query, normalize_embeddings=True)
    with connect() as conn:
        rows = conn.execute(SEARCH_SQL, {"v": vector, "q": body.query}).fetchall()
    return {"ids": [r[0] for r in rows]}