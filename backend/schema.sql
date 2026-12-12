CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  major VARCHAR(100),
  role VARCHAR(20) NOT NULL DEFAULT 'reader'
    CHECK (role IN ('reader', 'librarian', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
