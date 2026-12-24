# HOTS Exam Desk — Online CBT Examination Platform

A React + TypeScript starter for a dedicated online examination platform. The current UI is a **local preview with sample data**. It is not connected to a live database and must not be used for live examinations yet.

## Agreed first-release scope

- 25–100 students expected to sit an examination at the same time.
- Five to seven initial course spaces, with no artificial course-count limit in the application design.
- Question entry by manual form and CSV bulk import.
- Individual student accounts.
- Timed examinations, automatic submission and objective marking.
- Manual marking for essay/theory responses.
- Results, attempt history and course-level reporting.

## Technology architecture

| Layer | Choice | Responsibility |
|---|---|---|
| Web application | React + TypeScript + Vite | Admin dashboard and student portal |
| Identity | Neon Managed Better Auth | Individual admin/student accounts and sessions |
| Database | Neon Postgres | Courses, questions, exams, attempts and results |
| Browser database access | Neon Data API + Postgres RLS | Secure app queries with JWT-backed row policies |
| Trusted exam operations | Neon Functions (or secured server functions) | Start attempt, autosave, submit, mark, create student accounts |
| Hosting | Vercel or Cloudflare Pages | Static frontend hosting; select after initial setup |

## Exam security rules

1. Correct answer keys are stored separately from question prompts and options.
2. Student browsers never receive answer keys before submission.
3. The server records `started_at` and `deadline_at`; the browser countdown is display-only.
4. Starting, saving and submitting an attempt must validate the authenticated student, exam availability, attempt allowance and server deadline.
5. Objective scoring runs in trusted server-side code. Theory answers remain pending until an authorised marker grades them.
6. The browser may contain only public Neon Auth and Data API URLs. Never expose `DATABASE_URL` or a privileged database credential in `VITE_*` variables.
7. Admin permissions come from the protected `profiles.role` field, not user-editable auth metadata.

## Run the local preview

Requirements: Node.js 20.19+, 22.12+ or 24+.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173`.

To check the project:

```bash
npm run typecheck
npm run build
```

## Preview functions currently implemented

- Overview dashboard with seven placeholder course spaces.
- Course list and add-course form (browser-only demo state).
- Question bank filter by course.
- Add multiple-choice and true/false questions manually.
- Download a CSV template.
- Import CSV questions with required-column, course-code, answer and marks validation.
- Examination draft form with course, question count, marks, schedule and duration.
- Sample student directory and student sign-in preview.
- Results dashboard placeholder.

All changes in the preview are held in React state only. A refresh resets the sample records. Authentication, student invitations, publishing, secure timers, autosave, final submission and score calculations are not yet connected to a backend.

## CSV question format

The template is available at `public/question-bank-template.csv` and contains these columns:

```csv
course_code,topic,question,type,option_a,option_b,option_c,option_d,correct_answer,marks
```

Supported in this first import pass:

- `single_choice`: supply at least two options and a `correct_answer` of A, B, C or D.
- `true_false`: use `correct_answer` A for True or B for False. The two options can be left blank; True/False will be added automatically.

Each `course_code` must already exist in the course list. Keep a copy of the import file as the source record for the questions. The backend phase will add import preview, duplicate detection, per-row error download and an atomic database import.

## Existing Neon project setup

The dedicated Neon project has already been created and is named **Hots exam desk**. Use that project for this application; do not create another project or reuse the database of another application.

1. In the Neon Console, open **Hots exam desk** and confirm its default branch is ready.
2. Enable **Managed Better Auth** for the project.
3. Enable the **Neon Data API** and select Managed Better Auth as its authentication provider. Ensure Row-Level Security is enabled for every exposed application table.
4. Review `database/schema/initial_schema.sql` before running it in this project's SQL Editor. Do not run the schema until the Neon Auth and Data API configuration is confirmed.
5. Copy the Auth URL from **Settings → Better Auth → Project Info** and the Data API URL from **Data API**.
6. Copy `.env.example` to `.env.local` and set `VITE_NEON_AUTH_URL` and `VITE_NEON_DATA_API_URL`. The Data API URL is a public HTTPS endpoint, not a Postgres connection string.
7. Keep `DATABASE_URL` and `NEON_AUTH_JWKS_URL` server-side only. Never prefix them with `VITE_`.
8. Create the first admin user using Managed Better Auth. Then, in the Neon SQL Editor, locate that verified user in `neon_auth.user` and insert the exact user ID into `public.profiles` with role `admin`.

Do not paste real passwords or connection strings into source files or chat. Store server-only credentials in the hosting provider's environment settings.

## Remaining backend work before real use

- Connect Neon Managed Better Auth and route guards for admin/student roles.
- Add secure admin student invitation/account creation.
- Complete persistent CRUD for courses, categories, questions and answer keys, with strict RLS.
- Add bulk CSV import into Postgres with a transaction and row-level error report.
- Add exam builder backed by a saved question set or random selection rules.
- Implement trusted endpoints for start attempt, save answer and submit/auto-submit.
- Validate all exam dates and deadlines using database/server time.
- Implement objective grading and manual marking workflow.
- Build result publication and export.
- Add audit logs, backups, rate limits and exam concurrency/load tests.

## Capacity note

The target is 25–100 concurrent students. Free-tier services have quotas and may pause, throttle or impose compute/storage limits. Capacity must be tested under realistic traffic before relying on the platform for a real examination. Do not promise a 100-student exam based only on the local preview or a free-plan badge. Run a load test and confirm the current Neon and hosting limits before launch.
