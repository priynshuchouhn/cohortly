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

## Second wave of features

| Feature | Where | Notes |
| --- | --- | --- |
| Bulk import | People → Import CSV; `POST /api/people/import` | Preview first (nothing written), then commit valid rows. Temporary passwords are shown once and downloadable. Max 300 rows. |
| Institution settings | Settings (admins); `GET/PATCH /api/institution` | Points per difficulty, QR lifetime, check-in window, late cut-off, late-work window and penalty, rubric, reminder timing. |
| Audit log | Settings → Audit log; `GET /api/audit` | Attendance overrides, password resets, evaluations and re-evaluations, extensions, imports, settings, people, sessions, cohorts, curriculum. Admin only. |
| Search, filters, paging | People, Evaluations, Audit log | Filters live in the address, 25 rows per page. APIs take the same query parameters and return `X-Total-Count`. |
| Rubrics and inline comments | Submission page | Marks are derived from rubric scores. Staff click a line number to comment. Evaluated work can be reopened. |
| Extensions and late policy | Assignment page; `POST /api/assignments/:id/extensions` | Per-student deadlines. Late work is accepted for the configured days, flagged, and earns fewer leaderboard points. |
| Student progress | My progress (students), `/students/:id` (staff) | Attendance history, every submission with feedback, marks over time, module progress. |
| Discussion | Assignment and session pages; `/api/discussions` | Questions with replies, visible to the cohort. Authors and staff can remove posts. |
| Streaks and badges | Progress page, leaderboard | Weekly submission streak; badges are worked out from existing records, nothing extra is stored. |
| Absence requests | Session page (students), attendance page (staff) | Approved requests are recorded as `EXCUSED` and do not count against attendance. |
| Calendar feed | Settings → Calendar feed; `/api/calendar/:token` | Private iCal link with sessions and deadlines. Creating a new link revokes the old one. |
| Recurring sessions | Calendar → Schedule session → Repeat | Chosen weekdays for up to 26 weeks, created in one request. |
| Reminders | `src/lib/reminders.ts`, run by the scheduler and `POST /api/cron` | Before deadlines (students with work left), an hour before sessions, and to instructors for submissions waiting too long. Each is sent once. |
| Cohort comparison | Analytics → Compare cohorts | Side-by-side measures and approvals per week for the last eight weeks. |
| Installable app and push | `src/app/manifest.ts`, `public/sw.js`, Settings → This device | Needs `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`; without them everything still arrives in the inbox. |
| In-app check-in | Check in (students) | Camera scanner for the instructor's QR code; the phone camera app still works too. |
| Curriculum editing | Curriculum | Instructors as well as admins can add and edit modules. |
| Tests | `npm test` (`test:unit`, `test:routes`) | Route tests call the real handlers against a separate `cohortly_test` database and need MongoDB running. |

Not verified in a real environment: push delivery to an actual device, the install prompt on a phone, the camera scanner with a real camera, and calendar apps subscribing to the feed (the feed's output is tested).
