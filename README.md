# HOTS Exam Desk

A standalone computer-based testing (CBT) platform for managing course question banks and delivering timed online examinations.

## Current status

**Interactive UI preview deployed. Backend is not yet connected.**

The current site is a browser-only prototype:
- Course dashboard with seven illustrative courses.
- Create course records.
- Add multiple-choice and true/false questions manually.
- Download a CSV question template and import question rows.
- Create local examination drafts with duration and schedule.
- View a sample student directory.
- Open a sample student exam and test a local countdown and demo auto-marking.

Demo changes are saved in the current browser's local storage only. They are not shared with other users or stored in Neon. Sample users and sample scores are not real student records. Do not use the preview for actual examinations.

## Agreed first-release requirements

- 25–100 students expected to take an examination concurrently.
- Five to seven initial courses, with room to add more.
- Manual question creation and bulk CSV import.
- Individual student accounts.
- Question banks grouped by course and topic.
- Timed exams, server-enforced deadlines, autosave and automatic submission.
- Random question and option ordering.
- Automatic objective marking and manual theory/essay marking.
- Result approval, publication, history and reports.

## Architecture

| Layer | Technology | Purpose |
|---|---|---|
| UI preview | HTML, CSS and JavaScript | Current interactive admin and student-demo screens |
| Application | React + TypeScript (next implementation phase) | Maintainable admin and student portals |
| Identity | Existing Neon Managed Better Auth | Individual admin and student accounts |
| Database | Existing Neon Postgres project **Hots exam desk** | Courses, questions, exams, attempts and scores |
| Data access | Neon Data API + Row-Level Security, or trusted server API | Authenticated, least-privilege access |
| Exam lifecycle | Trusted server/database functions | Server-time deadline, autosave, submit and marking |
| Hosting | Vercel | Preview and later production deployment |

## Security requirements before live use

1. Keep answer keys separate from student-visible question and option data.
2. Never send correct answers or marking keys to student browsers before submission.
3. Record attempt start and deadline on the server. A browser countdown is display-only.
4. Validate student identity, exam availability, enrollment, attempt count and deadline on every attempt operation.
5. Grade objective questions in trusted server-side code. Keep theory/essay answers pending until a permitted marker grades them.
6. Protect administrative roles in the database; never trust user-editable profile metadata.
7. Never put a privileged Postgres connection string, password, Neon API token or server secret in browser code or a `VITE_*` variable.

## Neon project

The Neon project already exists:
- Name: **Hots exam desk**
- Project ID: `muddy-bonus-43945124`
- Default branch: `production`
- PostgreSQL 18
- Neon Managed Better Auth is already provisioned.

The Neon Data API was not enabled at last inspection. Authentication and Data API configuration can be completed after the public UI preview is reviewed. Do not run the draft schema until its Neon Auth identity and RLS assumptions have been verified against the live Neon configuration.

## CSV import format

The intended template columns are:

```csv
course_code,topic,question,type,option_a,option_b,option_c,option_d,correct_answer,marks
```

Current preview import supports `single_choice` and `true_false`. The persistent importer must add full validation, duplicate detection, row-level error reporting and atomic database writes.

## Development and release sequence

1. Confirm the visual preview and navigation.
2. Implement persistent course and question-bank management in Neon.
3. Connect admin authentication and role protection.
4. Implement exam construction, publishing and student access.
5. Implement server-authoritative attempt timing, autosave, auto-submit and objective marking.
6. Add manual marking, result approval and reporting.
7. Add individual student accounts and course enrollment management.
8. Run functional, security and concurrency tests for 25–100 simultaneous students.
9. Only then promote a reviewed build to production.

## Capacity

A free-tier preview does not guarantee production capacity. Review current Neon and Vercel quotas and perform a realistic concurrent-user load test before scheduling an actual examination.
