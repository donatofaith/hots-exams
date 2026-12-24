CREATE TABLE student_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  student_number text NOT NULL UNIQUE,
  email text NOT NULL,
  account_status hots_account_status NOT NULL DEFAULT 'pending',
  auth_user_id uuid UNIQUE REFERENCES neon_auth."user"(id) ON DELETE SET NULL,
  created_by uuid REFERENCES app_users(auth_user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX student_records_email_lower_key ON student_records (lower(email));
CREATE INDEX student_records_status_idx ON student_records (account_status, student_number);
CREATE TRIGGER student_records_updated_at BEFORE UPDATE ON student_records FOR EACH ROW EXECUTE FUNCTION hots_set_updated_at();
ALTER TABLE student_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_users ADD COLUMN student_record_id uuid UNIQUE REFERENCES student_records(id) ON DELETE SET NULL;