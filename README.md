# HOTS Exam Desk

HOTS Exam Desk is a computer-based testing platform with **one administration dashboard**. Live invigilation is a section inside that dashboard, not a separate invigilator dashboard. Students use individual accounts to access examinations assigned to them; student access is an exam-taking route, not a second management dashboard.

## Current branch: feature/admin-cbt-foundation

This branch replaces the old single-file HTML/localStorage prototype with a React + TypeScript admin workspace.

### UI foundation included
- One admin workspace: Overview, Courses, Question Bank, Examinations, Live Monitoring, Students, Results & Marking, Settings.
- Integrated invigilator view with candidate progress, elapsed time, connection status, autosave recency and flagged events (illustrative data only).
- Manual question entry and CSV bulk-import/template interface.
- Exam builder with defaults of 60 questions and 100 total marks; both are editable for every exam.
- Normalised scoring mode (raw 45/60 becomes 75/100) and direct scoring mode.
- Responsive layouts for desktop and mobile.

### Important status
This is still a UI preview. The UI state in this branch is in memory and uses illustrative sample records. It is not connected to persisted Neon data yet and must not be used for real examinations.

## Architecture
- Frontend: React + TypeScript + Vite.
- Identity: existing Neon Managed Better Auth in the Neon project.
- Database: Neon PostgreSQL.
- Application data access: trusted Vercel server functions using the server-only DATABASE_URL and @neondatabase/serverless.
- Hosting: Vercel.
- Database development branch: cbt-development.
- Git development branch: feature/admin-cbt-foundation.

The Neon Data API is intentionally not enabled. New application data access should go through trusted server endpoints. Never expose DATABASE_URL, Postgres passwords or Neon API tokens in browser code or VITE_ variables.

## Database migration
The initial schema migration is db/migrations/0001_initial.sql. It is designed for the isolated cbt-development branch and includes:
- app user profiles linked to neon_auth.user
- courses, enrolments and topics
- questions, options and a separate answer-key table
- exam configuration and question selection
- assigned students, attempts, question snapshots and saved answers
- invigilation events, result review and audit logs

Apply only to cbt-development first. Do not apply to the production branch until reviewed and tested.

## Examination defaults and scoring
New exams are prefilled with 60 questions and a total score of 100. Both fields are editable per examination.

Normalised mode:
final score = (raw awarded marks / raw available marks) * configured total score

Direct mode:
the sum of selected question marks must equal the configured total before publishing.

The chosen scoring mode and scoring inputs must be snapshotted into the attempt so later edits to an exam cannot alter an existing result.

## Question CSV
Header:
course_code,topic,question,type,option_a,option_b,option_c,option_d,correct_answer,marks,difficulty

Supported types in the planned database:
single_choice, multiple_select, true_false, short_answer, essay

The current import UI is preview-only. The persistent importer still needs strict validation, row-level error reporting, duplicate handling and atomic writes.

## Security and examination integrity
- Correct answers are stored separately and must never be delivered with student-facing question data.
- Attempt start time and deadline are assigned by the server.
- Browser countdown is display-only; changing the device clock must not extend an attempt.
- Every attempt endpoint must verify the signed-in identity, student role, exam assignment, exam availability, attempt count and deadline.
- Autosaves must be idempotent and restricted to questions in that attempt.
- Objective marking runs in trusted server-side code.
- Theory answers remain pending until manually marked.
- Every admin action and invigilation event is auditable.
- Browser focus or network events are signals for review, not proof of misconduct.

## Release checklist
Before real candidates use the platform:
1. Integrate Neon Managed Better Auth and protected admin access.
2. Bootstrap the first admin securely; do not allow public sign-up to self-select an admin role.
3. Implement persistent CRUD endpoints for courses, question banks, students, exams and assignments.
4. Implement publish and schedule workflows.
5. Implement server-authoritative attempts, autosave, submission and automatic objective marking.
6. Implement manual theory marking, review, approval and result release.
7. Connect live monitoring to actual attempt/event data.
8. Test full flows and load test 25–100 simultaneous candidates, including dropped connections and recovery.
9. Verify all relevant free-plan service quotas before scheduling a real exam.
