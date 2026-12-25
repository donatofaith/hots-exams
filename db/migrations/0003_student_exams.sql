-- Student exams: settings table, one open attempt per student, automatic marking.
-- Safe to run more than once.
BEGIN;

CREATE TABLE IF NOT EXISTS platform_settings (
  id integer PRIMARY KEY CHECK(id=1),
  admin_display_name text NOT NULL DEFAULT 'Super Admin',
  default_questions_per_exam integer NOT NULL DEFAULT 60,
  default_total_score numeric(8,2) NOT NULL DEFAULT 100,
  default_pass_score numeric(8,2) NOT NULL DEFAULT 40,
  default_duration_minutes integer NOT NULL DEFAULT 60,
  default_max_attempts integer NOT NULL DEFAULT 1,
  default_score_mode hots_score_mode NOT NULL DEFAULT 'normalise',
  default_randomise_questions boolean NOT NULL DEFAULT true,
  default_shuffle_options boolean NOT NULL DEFAULT true,
  default_allow_backtracking boolean NOT NULL DEFAULT true,
  default_show_result_immediately boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO platform_settings(id) VALUES(1) ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS attempts_one_open_idx
  ON exam_attempts(exam_id,student_id) WHERE status='in_progress';

-- Adds up the marks. Runs after submission and after each written answer is marked.
CREATE OR REPLACE FUNCTION hots_score_attempt(p_attempt uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_raw numeric; v_available numeric; v_unmarked int; v_manual numeric;
  v_total numeric; v_mode hots_score_mode; v_final numeric;
BEGIN
  SELECT COALESCE(sum(aa.awarded_marks),0), COALESCE(sum(aq.marks_available),0),
         count(*) FILTER (WHERE aa.question_id IS NOT NULL AND aa.awarded_marks IS NULL),
         COALESCE(sum(aa.awarded_marks) FILTER (WHERE aa.marked_by IS NOT NULL),0)
    INTO v_raw, v_available, v_unmarked, v_manual
    FROM attempt_questions aq
    LEFT JOIN attempt_answers aa ON aa.attempt_id=aq.attempt_id AND aa.question_id=aq.question_id
   WHERE aq.attempt_id=p_attempt;
  SELECT a.total_score, e.score_mode INTO v_total, v_mode
    FROM exam_attempts a JOIN exams e ON e.id=a.exam_id WHERE a.id=p_attempt;
  IF v_unmarked=0 THEN
    v_final := round(CASE WHEN v_mode='direct' THEN v_raw
                          WHEN v_available>0 THEN v_raw*v_total/v_available ELSE 0 END, 2);
  END IF;
  UPDATE exam_attempts
     SET raw_score=v_raw, final_score=v_final,
         percentage=CASE WHEN v_final IS NOT NULL AND v_total>0 THEN round(v_final*100/v_total,2) END,
         status=CASE WHEN v_unmarked=0 THEN 'marked' ELSE 'awaiting_manual_mark' END::hots_attempt_status
   WHERE id=p_attempt;
  INSERT INTO result_reviews(attempt_id,manual_marks,final_score,status)
  VALUES(p_attempt,v_manual,v_final,'awaiting_review')
  ON CONFLICT(attempt_id) DO UPDATE
     SET manual_marks=EXCLUDED.manual_marks, final_score=EXCLUDED.final_score,
         status='awaiting_review', updated_at=now();
END $$;

-- Closes one attempt and marks the objective answers. Returns false if it was already closed.
CREATE OR REPLACE FUNCTION hots_finalize_attempt(p_attempt uuid, p_auto boolean) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM exam_attempts WHERE id=p_attempt AND status='in_progress' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE attempt_answers aa
     SET is_correct=g.ok,
         awarded_marks=CASE WHEN g.ok IS NULL THEN NULL WHEN g.ok THEN g.marks ELSE 0 END,
         marked_at=CASE WHEN g.ok IS NULL THEN NULL ELSE now() END
    FROM (
      SELECT x.question_id, aq.marks_available AS marks,
        CASE
          WHEN q.question_type IN ('single_choice','multiple_select') THEN
            COALESCE((SELECT array_agg(DISTINCT v ORDER BY v) FROM jsonb_array_elements_text(
              CASE WHEN jsonb_typeof(x.response_payload->'optionKeys')='array' THEN x.response_payload->'optionKeys' ELSE '[]'::jsonb END) v)
            = (SELECT array_agg(DISTINCT v ORDER BY v) FROM jsonb_array_elements_text(k.answer_payload->'correctOptionKeys') v), false)
          WHEN q.question_type='true_false' THEN
            COALESCE(x.response_payload->'value' = k.answer_payload->'correctValue', false)
          WHEN btrim(COALESCE(x.response_payload->>'text',''))='' THEN false
          WHEN q.question_type='short_answer' AND EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(COALESCE(k.answer_payload->'acceptedAnswers','[]'::jsonb)) v
             WHERE lower(regexp_replace(btrim(v),'\s+',' ','g'))
                 = lower(regexp_replace(btrim(x.response_payload->>'text'),'\s+',' ','g'))) THEN true
          ELSE NULL  -- needs a person to mark it
        END AS ok
      FROM attempt_answers x
      JOIN attempt_questions aq ON aq.attempt_id=x.attempt_id AND aq.question_id=x.question_id
      JOIN questions q ON q.id=x.question_id
      LEFT JOIN question_answer_keys k ON k.question_id=x.question_id
      WHERE x.attempt_id=p_attempt
    ) g
   WHERE aa.attempt_id=p_attempt AND aa.question_id=g.question_id;

  UPDATE exam_attempts
     SET status='submitted', submitted_at=LEAST(now(),deadline_at), auto_submitted=p_auto
   WHERE id=p_attempt;
  PERFORM hots_score_attempt(p_attempt);
  RETURN true;
END $$;

-- Submits every attempt whose time is up, even when the phone is off.
-- The 10 seconds let a last answer that is already on its way arrive.
CREATE OR REPLACE FUNCTION hots_finalize_due() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT id FROM exam_attempts
            WHERE status='in_progress' AND deadline_at < now() - interval '10 seconds'
            ORDER BY id FOR UPDATE SKIP LOCKED
  LOOP
    IF hots_finalize_attempt(r.id,true) THEN n := n+1; END IF;
  END LOOP;
  RETURN n;
END $$;

COMMIT;
