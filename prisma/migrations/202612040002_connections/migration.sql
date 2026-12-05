ALTER TABLE sync_jobs ADD COLUMN progress TEXT;
CREATE TABLE IF NOT EXISTS source_connections (
  course_id TEXT NOT NULL REFERENCES courses(id),
  account TEXT NOT NULL,
  code_digest TEXT,
  expires_at TEXT NOT NULL,
  connected_at TEXT,
  PRIMARY KEY(course_id,account)
);
