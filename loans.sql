CREATE TABLE IF NOT EXISTS loans (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  borrowed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_at TIMESTAMPTZ NOT NULL,
  returned_at TIMESTAMPTZ,
  renewals SMALLINT NOT NULL DEFAULT 0
);
-- Mỗi người chỉ được mượn một tài liệu một lần tại một thời điểm
CREATE UNIQUE INDEX IF NOT EXISTS one_open_loan
  ON loans (user_id, document_id) WHERE returned_at IS NULL;
