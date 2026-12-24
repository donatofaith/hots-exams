CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE hots_user_role AS ENUM ('admin','student');
CREATE TYPE hots_account_status AS ENUM ('pending','active','suspended');
CREATE TYPE hots_question_type AS ENUM ('single_choice','multiple_select','true_false','short_answer','essay');
CREATE TYPE hots_exam_status AS ENUM ('draft','scheduled','published','live','closed','completed','archived');
CREATE TYPE hots_attempt_status AS ENUM ('in_progress','submitted','auto_submitted','expired','awaiting_manual_mark','marked','approved','released');
CREATE TYPE hots_score_mode AS ENUM ('normalise','direct');

CREATE OR REPLACE FUNCTION hots_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TABLE app_users (
  auth_user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  role hots_user_role NOT NULL DEFAULT 'student',
  full_name text NOT NULL,
  student_number text UNIQUE,
  account_status hots_account_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  department text,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE course_enrollments (
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES app_users(auth_user_id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  status hots_account_status NOT NULL DEFAULT 'active',
  PRIMARY KEY(course_id,student_id)
);

CREATE TABLE topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(course_id,name)
);

CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  topic_id uuid REFERENCES topics(id) ON DELETE SET NULL,
  created_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  question_type hots_question_type NOT NULL,
  prompt text NOT NULL,
  explanation text,
  default_marks numeric(8,3) NOT NULL CHECK(default_marks>0),
  difficulty text NOT NULL DEFAULT 'medium' CHECK(difficulty IN ('easy','medium','hard')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE question_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_key text NOT NULL,
  option_text text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE(question_id,option_key),
  UNIQUE(question_id,sort_order)
);

-- Sensitive marking keys are separate from question prompts and options.
CREATE TABLE question_answer_keys (
  question_id uuid PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
  answer_payload jsonb NOT NULL,
  marking_notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  title text NOT NULL,
  instructions text,
  status hots_exam_status NOT NULL DEFAULT 'draft',
  opens_at timestamptz,
  closes_at timestamptz,
  duration_seconds integer NOT NULL DEFAULT 3600 CHECK(duration_seconds>0),
  questions_per_attempt integer NOT NULL DEFAULT 60 CHECK(questions_per_attempt BETWEEN 1 AND 500),
  total_score numeric(8,2) NOT NULL DEFAULT 100 CHECK(total_score>0),
  score_mode hots_score_mode NOT NULL DEFAULT 'normalise',
  pass_score numeric(8,2) NOT NULL DEFAULT 40 CHECK(pass_score>=0),
  max_attempts integer NOT NULL DEFAULT 1 CHECK(max_attempts BETWEEN 1 AND 10),
  randomise_questions boolean NOT NULL DEFAULT true,
  shuffle_options boolean NOT NULL DEFAULT true,
  allow_backtracking boolean NOT NULL DEFAULT true,
  show_result_immediately boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(closes_at IS NULL OR opens_at IS NULL OR closes_at>opens_at)
);

CREATE TABLE exam_questions (
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  position integer,
  marks_override numeric(8,3) CHECK(marks_override IS NULL OR marks_override>0),
  PRIMARY KEY(exam_id,question_id)
);

CREATE TABLE exam_question_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  topic_id uuid REFERENCES topics(id) ON DELETE SET NULL,
  difficulty text CHECK(difficulty IN ('easy','medium','hard')),
  question_count integer NOT NULL CHECK(question_count>0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE exam_assignments (
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES app_users(auth_user_id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(exam_id,student_id)
);

CREATE TABLE exam_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES app_users(auth_user_id) ON DELETE RESTRICT,
  attempt_number integer NOT NULL CHECK(attempt_number>0),
  status hots_attempt_status NOT NULL DEFAULT 'in_progress',
  started_at timestamptz NOT NULL DEFAULT now(),
  deadline_at timestamptz NOT NULL,
  submitted_at timestamptz,
  raw_score numeric(10,3),
  final_score numeric(10,2),
  total_score numeric(10,2) NOT NULL,
  percentage numeric(6,2),
  auto_submitted boolean NOT NULL DEFAULT false,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(exam_id,student_id,attempt_number)
);

-- Question snapshots contain question content and options, never marking keys.
CREATE TABLE attempt_questions (
  attempt_id uuid NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  position integer NOT NULL CHECK(position>0),
  marks_available numeric(8,3) NOT NULL CHECK(marks_available>0),
  question_snapshot jsonb NOT NULL,
  PRIMARY KEY(attempt_id,question_id),
  UNIQUE(attempt_id,position)
);

CREATE TABLE attempt_answers (
  attempt_id uuid NOT NULL,
  question_id uuid NOT NULL,
  response_payload jsonb NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  awarded_marks numeric(8,3),
  is_correct boolean,
  marked_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  marked_at timestamptz,
  marker_feedback text,
  PRIMARY KEY(attempt_id,question_id),
  FOREIGN KEY(attempt_id,question_id) REFERENCES attempt_questions(attempt_id,question_id) ON DELETE CASCADE
);

CREATE TABLE invigilation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  severity text NOT NULL DEFAULT 'info' CHECK(severity IN ('info','warning','critical')),
  description text NOT NULL,
  event_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text
);

CREATE TABLE result_reviews (
  attempt_id uuid PRIMARY KEY REFERENCES exam_attempts(id) ON DELETE CASCADE,
  manual_marks numeric(10,3),
  final_score numeric(10,2),
  status text NOT NULL DEFAULT 'awaiting_review' CHECK(status IN ('awaiting_review','approved','rejected')),
  reviewed_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX courses_active_idx ON courses(is_active,code);
CREATE INDEX questions_course_topic_idx ON questions(course_id,topic_id,is_active);
CREATE INDEX questions_type_difficulty_idx ON questions(question_type,difficulty);
CREATE INDEX exams_status_schedule_idx ON exams(status,opens_at,closes_at);
CREATE INDEX assignments_student_idx ON exam_assignments(student_id,exam_id);
CREATE INDEX attempts_exam_status_idx ON exam_attempts(exam_id,status,started_at);
CREATE INDEX attempts_student_idx ON exam_attempts(student_id,started_at DESC);
CREATE INDEX attempts_deadline_idx ON exam_attempts(status,deadline_at);
CREATE INDEX invigilation_attempt_time_idx ON invigilation_events(attempt_id,occurred_at DESC);
CREATE INDEX audit_entity_idx ON audit_logs(entity_type,entity_id,created_at DESC);

CREATE TRIGGER courses_updated_at BEFORE UPDATE ON courses FOR EACH ROW EXECUTE FUNCTION hots_set_updated_at();
CREATE TRIGGER questions_updated_at BEFORE UPDATE ON questions FOR EACH ROW EXECUTE FUNCTION hots_set_updated_at();
CREATE TRIGGER exams_updated_at BEFORE UPDATE ON exams FOR EACH ROW EXECUTE FUNCTION hots_set_updated_at();
CREATE TRIGGER attempts_updated_at BEFORE UPDATE ON exam_attempts FOR EACH ROW EXECUTE FUNCTION hots_set_updated_at();

ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_question_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempt_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE invigilation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE result_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
