# Cohortly

Institution-managed DSA learning, attendance, and cohort operations in one Next.js + MongoDB application.

## Start locally

1. Install Node.js 20+ and Docker Desktop. Open Docker Desktop and wait until its engine reports that it is running.
2. Copy `.env.example` to `.env.local` and set a strong `JWT_SECRET`.
3. Run `npm install`.
4. Run `npm run db:up` to start MongoDB and wait for it to become healthy.
5. Run `npm run seed`.
6. Run `npm run dev` and open http://localhost:3000.

MongoDB runs on `127.0.0.1:27017` and stores its data in the named Docker volume `cohortly_mongodb_data`. Useful commands:

```bash
npm run db:logs   # Follow MongoDB logs
npm run db:down   # Stop MongoDB without deleting its data
docker compose down --volumes # Stop MongoDB and delete local data
```

If `db:up` reports that it cannot connect to `docker.sock`, Docker Desktop is not running yet. Start Docker Desktop, wait for the engine to initialize, and run `npm run db:up` again.

Seeded accounts use `Cohortly@123`:

- `admin@cohortly.dev`
- `instructor@cohortly.dev`
- `student@cohortly.dev`

All seeded screens are development data. The app does not silently substitute fake records when MongoDB is unavailable.

### Create only a production administrator

Add `SEED_ADMIN_EMAIL` and a password of at least 12 characters to `.env.local`, optionally adjust the institution values from `.env.example`, then run:

```bash
npm run seed:admin
```

The command is safe to repeat: it creates a missing institution and administrator, but does not overwrite an existing account. To intentionally reset an existing administrator, run it with `SEED_ADMIN_RESET_PASSWORD=true`, then remove the seed password from `.env.local`.

## Backend API

- Auth: `POST /api/auth/login`, `logout`, `password`; `GET /api/auth/google` and `/callback`
- People and cohorts: `GET|POST /api/people`, `PATCH /api/people/:id`, `GET|POST /api/cohorts`, `PATCH /api/cohorts/:id`
- Curriculum and work: `GET|POST /api/modules`, `PATCH /api/modules/:id`, `GET|POST /api/assignments`, `PATCH /api/assignments/:id`
- Sessions: `GET|POST /api/sessions`, `PATCH /api/sessions/:id`, `POST|DELETE /api/sessions/:id/resources`
- Attendance: `POST /api/attendance/token`, `mark`, `manual`
- Submissions: `GET|POST /api/submissions`, `POST /api/submissions/:id/evaluate`, `GET /api/peer-reviews`, `POST|PATCH /api/peer-reviews/:id`
- Files: `POST /api/uploads`, `GET /api/files/:id`
- Other: `GET|POST /api/notifications`, `GET /api/export`, `POST /api/leetcode/sync`, `POST /api/cron/maintenance`, `POST /api/cron/leetcode`

## Optional configuration

All of these are off until set; see `.env.example`.

- **Google sign-in**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Register `<NEXT_PUBLIC_APP_URL>/api/auth/google/callback` as the redirect URI. It signs in existing accounts by verified email and never creates one.
- **Object storage**: uploads go to `./.data/uploads` (or `STORAGE_DIR`). Set `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and, for non-AWS providers, `S3_ENDPOINT` to use a bucket instead.
- **Scheduled jobs**: a long-running server closes ended sessions every five minutes and refreshes LeetCode profiles every six hours. With an external scheduler, set `SCHEDULER=off` and send `Authorization: Bearer <CRON_SECRET>`. Call `POST /api/cron/maintenance` every five minutes for ended sessions and reminders; call `POST /api/cron/leetcode` every six hours for LeetCode synchronization.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for boundaries and security decisions. The attendance token endpoint creates a session/cohort-bound HMAC token valid for the institution's `attendanceTokenSeconds` (15 by default). Tokens are only issued and accepted from 15 minutes before a session starts until it ends; arrivals more than 10 minutes after the start are recorded as late. It is intentionally reusable by many enrolled students during that window; the attendance unique index prevents duplicate records.

## Production notes

Use a MongoDB replica set, set a random `JWT_SECRET` of at least 32 characters (the app refuses to start sessions in production without one), add rate limiting at the reverse proxy (the built-in login limiter is per process), configure an S3-compatible object store for uploaded resources/audio, and run behind HTTPS. What is and is not built is tracked in `IMPLEMENTATION.md`.

New accounts created through `POST /api/people` receive a random temporary password, returned once in the response, and must replace it at first sign-in. Run `npm run typecheck`, `npm run lint` and `npm test` before committing.
