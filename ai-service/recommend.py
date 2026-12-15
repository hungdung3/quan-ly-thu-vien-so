import json

import numpy as np
from sklearn.metrics.pairwise import cosine_similarity


def load_vectors(conn):
    # Vector của mỗi tài liệu = trung bình vector các đoạn
    rows = conn.execute(
        "SELECT document_id, AVG(embedding)::text FROM chunks GROUP BY document_id").fetchall()
    return [r[0] for r in rows], np.array([json.loads(r[1]) for r in rows])


def similar(conn, document_id, top=4):
    ids, vectors = load_vectors(conn)
    if document_id not in ids:
        return []
    scores = cosine_similarity([vectors[ids.index(document_id)]], vectors)[0]
    return [ids[i] for i in scores.argsort()[::-1] if ids[i] != document_id][:top]


def rank(user_id, ids, vectors, rows, major_vector=None, top=4):
    """rows: (user_id, document_id, weight). Lai giữa nội dung và lọc cộng tác."""
    users = sorted({r[0] for r in rows} | {user_id})
    matrix = np.zeros((len(users), len(ids)))
    seen = set()
    for u, d, w in rows:
        if d in ids:
            matrix[users.index(u), ids.index(d)] = w
            if u == user_id:
                seen.add(d)
    me = matrix[users.index(user_id)]

    # Theo nội dung: hồ sơ là trung bình có trọng số các tài liệu đã đọc
    if me.sum() > 0:
        profile = me @ vectors / me.sum()
    else:
        profile = major_vector  # người mới: dựa vào ngành học
    content = (cosine_similarity([profile], vectors)[0]
               if profile is not None else np.zeros(len(ids)))

    # Lọc cộng tác: người có sở thích giống mình đã đọc gì
    near = cosine_similarity([me], matrix)[0]
    near[users.index(user_id)] = 0
    collab = near @ matrix
    if collab.max() > 0:
        collab = collab / collab.max()

    score = 0.6 * content + 0.4 * collab
    return [ids[i] for i in score.argsort()[::-1] if ids[i] not in seen and score[i] > 0][:top]


def for_you(conn, model, user_id, top=4):
    ids, vectors = load_vectors(conn)
    if not ids:
        return []
    # Đã đọc = 1 điểm; đánh giá 3-5 sao được cộng cao hơn, 1-2 sao không tính
    rows = conn.execute("""
        SELECT i.user_id, i.document_id,
               CASE WHEN r.stars IS NULL THEN 1 ELSE GREATEST(r.stars - 2, 0) END
        FROM (SELECT user_id, document_id FROM history WHERE action = 'view'
              UNION SELECT user_id, document_id FROM ratings) i
        LEFT JOIN ratings r ON r.user_id = i.user_id AND r.document_id = i.document_id
    """).fetchall()
    major = conn.execute("SELECT major FROM users WHERE id = %s", (user_id,)).fetchone()
    major_vector = model.encode(major[0]) if major and major[0] else None
    return rank(user_id, ids, vectors, rows, major_vector, top)