# Implementation status

Status reflects what a user can actually do, not which models exist.

## Working and exercised end to end

- [x] Next.js/TypeScript foundation, typecheck, lint, unit tests
- [x] Email/password sign-in, DB-backed sessions, role authorization, login rate limiting
- [x] Per-account temporary passwords, forced change at first sign-in, password change and admin reset that revoke old sessions
- [x] Tenant and cohort scoping on every API route and page
- [x] Role-aware shell and dashboards computed from real data
- [x] People: add, edit, move between cohorts, deactivate, reset password
- [x] Cohorts: create, edit, assign instructors, change status
- [x] Curriculum modules: create, edit, reorder, draft/publish; progressive unlocking for students
- [x] Assignments: create, edit, add problems, optional peer review and spoken explanation
- [x] Submissions: cohort, problem, deadline and module-unlock checks; append-only versions; similarity flags
- [x] Evaluation screen with version history and feedback
- [x] Peer review: automatic matching, anonymous review form, staff reassignment
- [x] Sessions: schedule, edit, cancel, restore; detail page with resources (links and uploaded files)
- [x] Attendance: rotating QR code, scan-to-check-in, late detection, manual override, absences recorded when a session closes
- [x] Notification inbox with unread count
- [x] Leaderboard by points from verified solutions
- [x] Analytics: attendance and submission charts, per-student risk signals, CSV export (students, attendance, submissions)
- [x] File storage on local disk, with access checks on every download
- [x] Browser audio recorder for spoken explanations
- [x] LeetCode sync: solved counts and a check of each problem against recent accepted submissions
- [x] Scheduled jobs: in-process timer, plus `POST /api/cron` for platform schedulers

## Built but not verified against the real service

- [ ] Google sign-in. Needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; only the "not configured" path has been run.
- [ ] S3-compatible storage driver. Needs a bucket and credentials; only the local-disk driver has been run.
- [ ] Audio recording in a real browser with a microphone. The upload, storage and playback path is tested; the recorder itself is not.

## Known limits

- Records are deactivated, cancelled or archived, never hard-deleted. Problems cannot be removed from an assignment once set.
- The login and sync rate limiters are per process.
- Audio downloads do not support HTTP range requests, so seeking may not work in Safari.
- Server-rendered times on the calendar, dashboard and attendance pages use the server's timezone.
- LeetCode has no official API; the sync reads its public GraphQL endpoint and may break if that changes.
