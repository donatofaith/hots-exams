-- The three schools. A student belongs to one. A course or exam with no school is for all schools.
-- Safe to run more than once.
BEGIN;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS school text CHECK (school IN ('certificate','diploma','bachelor'));
ALTER TABLE courses ADD COLUMN IF NOT EXISTS school text CHECK (school IN ('certificate','diploma','bachelor'));
ALTER TABLE exams ADD COLUMN IF NOT EXISTS school text CHECK (school IN ('certificate','diploma','bachelor'));
COMMIT;
