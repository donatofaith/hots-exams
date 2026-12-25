# HOTS Exam Desk

Online exams for Heaven-Oriented Theological Seminary. Students take exams on their phones; one admin area runs everything.

## How it works

**Students** open the link, create an account (name, school, email, password) and confirm their email with a code. When an exam is set they see a countdown, and Start turns on at the exam time. Answers save as they are picked. If the network drops, answers stay on the phone and are sent when it returns. Scores stay hidden until the admin releases them.

**Admin** adds a course and its questions, then sets an exam: date, start time, minutes, number of questions, and how long to stay open for late students (15 minutes unless changed). Each exam is for one school (Certificate, Diploma or Bachelor) or for all schools, and only those students see it. Schools can sit different exams at the same time.

**Questions from Word:** in Questions, choose a `.docx` file. The app reads the questions, options and answers in the browser (`src/admin/word.ts`), shows them for checking, and adds them only after the admin confirms. Pictures are not read.

**Time rules**
- Each student gets the full minutes from when they tap Start, but never past the closing time.
- Closing time = start time + minutes + late time. A 60-minute exam at 10:00 closes at 11:15.
- The admin can add 10 minutes or end the exam early. Anyone still writing is submitted with their saved answers.
- All times are Lagos time. The server decides the time, not the phone.

**Marking** happens in the database as soon as a paper is submitted. Essays, and short answers that don't match, wait for the admin.

## Parts

| Part | Where |
|---|---|
| Student screens | `src/student`, `src/AuthScreen.tsx` |
| Admin screens | `src/admin` |
| Student server code | `api/student.ts` |
| Admin server code | `api/admin/*` |
| Login relay, so phones keep the login | `api/auth.ts` |
| Login checks and roles | `server/admin.ts` |
| Database | `db/migrations`, run in number order |

React, TypeScript and Vite, hosted on Vercel. Neon Postgres and Neon Auth.

## Before this version goes live

1. Run `0003_student_exams.sql` and `0004_schools.sql` from `db/migrations` on the database. They are safe to run twice. The app needs them.
2. Set the variables in `.env.example` for the environment you deploy to.
3. Add the site address to the trusted domains in Neon Auth.
4. Do a trial exam with a few real phones.

## Safety rules

- Correct answers live in their own table and are never sent to students.
- The role (admin or student) comes from the database. Only `BOOTSTRAP_ADMIN_EMAIL` can become the first admin; admins add others in Settings.
- Never put `DATABASE_URL` in browser code or in a `VITE_` variable.
- Leaving the exam page (another app, tab or split screen) warns the student and is shown to the admin with the time away. It can't see a second phone.
- "Left the page" is a sign to look at, not proof of cheating.
