CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  last_success TEXT NOT NULL DEFAULT '',
  cursor_value TEXT,
  settings TEXT NOT NULL,
  scheduled_at TEXT
);
CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS course_enrollments (
  course_id TEXT NOT NULL REFERENCES courses(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  PRIMARY KEY(course_id, student_id)
);
CREATE TABLE IF NOT EXISTS contests (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  contest_date TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contests_course_date ON contests(course_id, contest_date);
CREATE TABLE IF NOT EXISTS contest_results (
  contest_id TEXT NOT NULL REFERENCES contests(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  payload TEXT NOT NULL,
  PRIMARY KEY(contest_id, student_id)
);
CREATE INDEX IF NOT EXISTS results_student ON contest_results(student_id);
CREATE TABLE IF NOT EXISTS ranking_snapshots (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  captured_at TEXT NOT NULL,
  dataset TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS snapshots_course_date ON ranking_snapshots(course_id, captured_at);
CREATE TABLE IF NOT EXISTS sync_jobs (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  kind TEXT NOT NULL CHECK(kind IN ('sync','import')),
  status TEXT NOT NULL CHECK(status IN ('queued','running','succeeded','partial','failed')),
  created_at TEXT NOT NULL,
  finished_at TEXT,
  detail TEXT,
  payload TEXT,
  lease TEXT,
  lease_until TEXT
);
CREATE INDEX IF NOT EXISTS jobs_course_status ON sync_jobs(course_id, status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_running_job ON sync_jobs(course_id) WHERE status='running';
CREATE UNIQUE INDEX IF NOT EXISTS one_queued_sync ON sync_jobs(course_id) WHERE status='queued' AND kind='sync';
