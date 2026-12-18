# Cohortly architecture

Cohortly is a modular monolith built with Next.js App Router and MongoDB. React server components render read-heavy screens. Route handlers validate requests, authorize the active user, and delegate to services. Services own business rules; Mongoose models own persistence and indexes.

## Modules

- Identity: cookie JWT sessions and role-based authorization.
- People: institutions, cohorts, students, and instructor assignments.
- Academics: configurable modules, sessions, resources, assignments, and submissions.
- Attendance: server-generated expiring tokens and unique attendance records.
- Evaluation: immutable submission versions, instructor decisions, eligibility calculation.
- Engagement: notifications and leaderboard projections.

External services sit behind adapters: `src/lib/leetcode.ts`, `src/lib/storage.ts` (local disk or S3-compatible) and `src/lib/google.ts`. Their failure never blocks core academic workflows; a failed LeetCode sync is recorded on the user and shown, and notification writes are best-effort.

## Where things live

- `src/lib/services.ts`: scoping helpers, dashboards, eligibility, similarity, submissions, attendance tokens.
- `src/lib/manage.ts`: create and edit operations for modules, assignments, people, cohorts, sessions, resources and manual attendance.
- `src/lib/reports.ts`: leaderboard, cohort analytics and CSV export.
- `src/lib/peer.ts`: peer-review matching and completion.
- `src/lib/jobs.ts` and `src/instrumentation.ts`: scheduled work.
- `src/components/api-form.tsx`, `modal.tsx`, `action-button.tsx`: the three building blocks every form and action in the UI uses.

## Security

Passwords are bcrypt hashes. The session cookie is an HTTP-only, same-site JWT that carries only the user id; role, cohort and account status are read from the database on every request, so deactivating a user or changing their password takes effect immediately. Session and attendance signing keys are derived separately from `JWT_SECRET`. API routes enforce roles, institution and cohort scope through shared helpers in `src/lib/services.ts`, and errors pass through `route()` in `src/lib/http.ts` so internal messages never reach clients. Attendance tokens are HMAC-signed, session-bound, short-lived, and can be reused by enrolled students while valid. Unique indexes prevent duplicate attendance and duplicate approved-problem credit.
