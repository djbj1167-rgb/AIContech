-- 시설물 안전 점검 플랫폼 스키마 (SQLite). 모든 시각은 epoch ms.

CREATE TABLE IF NOT EXISTS sites (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  model_type    TEXT NOT NULL CHECK (model_type IN ('bridge','tunnel')),
  model_version TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  login_id      TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  company       TEXT,
  role          TEXT NOT NULL CHECK (role IN ('admin','field')),
  password_hash TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL
);

-- 현장별 접근 권한. 관리자와 작업자 모두 여기에 등록된 현장만 접근한다.
CREATE TABLE IF NOT EXISTS user_sites (
  user_id TEXT NOT NULL REFERENCES users(id),
  site_id TEXT NOT NULL REFERENCES sites(id),
  PRIMARY KEY (user_id, site_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS counters (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

-- 사진·첨부 파일 메타데이터. 실제 파일은 storage_key 경로의 비공개 저장소에 있다.
CREATE TABLE IF NOT EXISTS files (
  id            TEXT PRIMARY KEY,
  site_id       TEXT NOT NULL REFERENCES sites(id),
  uploader_id   TEXT REFERENCES users(id),
  ref_type      TEXT NOT NULL CHECK (ref_type IN ('submission','action','record')),
  ref_id        TEXT NOT NULL,
  item_id       TEXT,
  category      TEXT,
  original_name TEXT,
  mime          TEXT NOT NULL,
  size          INTEGER NOT NULL,
  sha256        TEXT NOT NULL,
  storage_key   TEXT NOT NULL UNIQUE,
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_ref ON files(ref_type, ref_id);

-- 현장 접수. 분석, 검토, 조치, 작업 중지, 위험성 평가표가 모두 이 ID로 연결된다.
CREATE TABLE IF NOT EXISTS submissions (
  id                TEXT PRIMARY KEY,
  site_id           TEXT NOT NULL REFERENCES sites(id),
  submitter_id      TEXT NOT NULL REFERENCES users(id),
  client_request_id TEXT NOT NULL,
  model_type        TEXT NOT NULL,
  model_version     TEXT NOT NULL,
  element           TEXT NOT NULL,
  pos_x REAL NOT NULL, pos_y REAL NOT NULL, pos_z REAL NOT NULL,
  dir_x REAL NOT NULL, dir_y REAL NOT NULL, dir_z REAL NOT NULL,
  location_desc     TEXT,
  note              TEXT,
  analysis_status   TEXT NOT NULL DEFAULT 'pending'
                    CHECK (analysis_status IN ('pending','running','done','failed','insufficient')),
  is_sample         INTEGER NOT NULL DEFAULT 0,
  sample_ref        TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  UNIQUE (submitter_id, client_request_id)
);
CREATE INDEX IF NOT EXISTS idx_sub_site ON submissions(site_id, created_at);

-- AI 분석 시도 기록. 원본 출력(raw_output)은 수정하지 않고 시도마다 새 행을 추가한다.
CREATE TABLE IF NOT EXISTS ai_results (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id  TEXT NOT NULL REFERENCES submissions(id),
  attempt        INTEGER NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('running','done','failed','insufficient')),
  provider       TEXT NOT NULL,
  model          TEXT,
  is_test        INTEGER NOT NULL DEFAULT 0,
  prompt_version TEXT,
  policy_version TEXT,
  defect_type    TEXT,
  level          INTEGER,
  likelihood     INTEGER,
  severity       INTEGER,
  risk_score     INTEGER,
  rationale      TEXT,
  uncertainty    TEXT,
  evidence_gaps  TEXT,
  raw_output     TEXT,
  error_code     TEXT,
  error_message  TEXT,
  requested_by   TEXT,
  created_at     INTEGER NOT NULL,
  finished_at    INTEGER,
  UNIQUE (submission_id, attempt)
);

-- 관리자 검토. AI 원본과 별개로 최종 값, 사유, 이력을 남긴다. 가장 최근 행이 현재 값이다.
CREATE TABLE IF NOT EXISTS reviews (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id    TEXT NOT NULL REFERENCES submissions(id),
  ai_result_id     INTEGER REFERENCES ai_results(id),
  reviewer_id      TEXT NOT NULL REFERENCES users(id),
  final_type       TEXT NOT NULL,
  final_level      INTEGER NOT NULL,
  final_likelihood INTEGER NOT NULL,
  final_severity   INTEGER NOT NULL,
  final_score      INTEGER NOT NULL,
  corrected        INTEGER NOT NULL,
  reason           TEXT,
  policy_version   TEXT,
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_sub ON reviews(submission_id);

-- 작업 중지. 접수당 1건만 존재하며 중복 확인 요청은 기존 행을 반환한다.
CREATE TABLE IF NOT EXISTS work_stops (
  submission_id TEXT PRIMARY KEY REFERENCES submissions(id),
  status        TEXT NOT NULL DEFAULT 'stopped',
  reason        TEXT NOT NULL,
  actor_id      TEXT NOT NULL REFERENCES users(id),
  ai_result_id  INTEGER REFERENCES ai_results(id),
  score         INTEGER NOT NULL,
  created_at    INTEGER NOT NULL
);

-- 시정 조치. 작업 중지 상태와 별도로 저장한다.
CREATE TABLE IF NOT EXISTS actions (
  submission_id   TEXT PRIMARY KEY REFERENCES submissions(id),
  status          TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','completed')),
  assignee        TEXT,
  plan            TEXT,
  due_date        TEXT,
  completion_note TEXT,
  started_at      INTEGER,
  completed_at    INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS history (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  entity    TEXT NOT NULL CHECK (entity IN ('submission','record')),
  entity_id TEXT NOT NULL,
  site_id   TEXT,
  event     TEXT NOT NULL,
  actor_id  TEXT,
  detail    TEXT,
  at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_history_entity ON history(entity, entity_id);

-- 안전 교육 퀴즈
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id),
  status            TEXT NOT NULL CHECK (status IN ('in_progress','submitted')),
  threshold_percent REAL NOT NULL,
  policy_version    TEXT,
  total             INTEGER NOT NULL,
  correct           INTEGER,
  percent           REAL,
  passed            INTEGER,
  retake_of         TEXT REFERENCES quiz_attempts(id),
  started_at        INTEGER NOT NULL,
  submitted_at      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_quiz_user ON quiz_attempts(user_id, started_at);

CREATE TABLE IF NOT EXISTS quiz_questions (
  attempt_id  TEXT NOT NULL REFERENCES quiz_attempts(id),
  no          INTEGER NOT NULL,
  defect_type TEXT NOT NULL,
  level       INTEGER NOT NULL,
  seed        INTEGER NOT NULL,
  member      TEXT NOT NULL,
  answer      INTEGER,
  PRIMARY KEY (attempt_id, no)
);

-- 안전 자료: 아차사고, 안전작업허가서, 최초·수시 위험성 평가, 추가 위험 요인
CREATE TABLE IF NOT EXISTS records (
  id              TEXT PRIMARY KEY,
  site_id         TEXT NOT NULL REFERENCES sites(id),
  type            TEXT NOT NULL CHECK (type IN ('near_miss','work_permit','initial_assessment','ongoing_assessment','additional_hazard')),
  doc_no          TEXT NOT NULL,
  title           TEXT NOT NULL,
  company         TEXT,
  category        TEXT,
  work_type       TEXT,
  doc_date        TEXT,
  status          TEXT,
  action_status   TEXT,
  author_id       TEXT REFERENCES users(id),
  author_category TEXT,
  data            TEXT NOT NULL DEFAULT '{}',
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (site_id, type, doc_no)
);
CREATE INDEX IF NOT EXISTS idx_records_list ON records(site_id, type, doc_date);

CREATE TABLE IF NOT EXISTS record_items (
  id                 TEXT PRIMARY KEY,
  record_id          TEXT NOT NULL REFERENCES records(id),
  seq                INTEGER NOT NULL,
  work_type          TEXT,
  location           TEXT,
  subject            TEXT,
  hazards            TEXT,
  incident_type      TEXT,
  frequency          INTEGER,
  severity           INTEGER,
  score              INTEGER,
  grade              TEXT,
  priority           INTEGER NOT NULL DEFAULT 0,
  reduction_measures TEXT,
  residual_frequency INTEGER,
  residual_severity  INTEGER,
  residual_score     INTEGER,
  residual_grade     TEXT,
  headcount          INTEGER,
  assignee           TEXT,
  verifier           TEXT,
  work_from          TEXT,
  work_to            TEXT,
  policy_version     TEXT,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_record ON record_items(record_id, seq);

CREATE TABLE IF NOT EXISTS record_comments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id    TEXT NOT NULL REFERENCES records(id),
  item_id      TEXT REFERENCES record_items(id),
  author_id    TEXT NOT NULL REFERENCES users(id),
  author_group TEXT NOT NULL CHECK (author_group IN ('site_supervisor','safety_manager')),
  body         TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS hazard_ai_results (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id       TEXT NOT NULL REFERENCES records(id),
  status          TEXT NOT NULL CHECK (status IN ('done','failed','insufficient')),
  provider        TEXT NOT NULL,
  model           TEXT,
  is_test         INTEGER NOT NULL DEFAULT 0,
  original_output TEXT,
  error_message   TEXT,
  requested_by    TEXT,
  created_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS hazard_reviews (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id    TEXT NOT NULL REFERENCES records(id),
  ai_result_id INTEGER REFERENCES hazard_ai_results(id),
  reviewer_id  TEXT NOT NULL REFERENCES users(id),
  outcome      TEXT NOT NULL,
  rationale    TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);
