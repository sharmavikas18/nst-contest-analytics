# Newton School Contest Analytics

A local-first analytics application for course `u4fvf1rm9v2e`. The Global Leaderboard defaults to cumulative contest marks and includes filters, CSV export, exact score explanations, comparable snapshot movement, student profiles, contest statistics, and head-to-head reconciliation.

The application starts with the course dashboard locked. Newton School’s own device-code flow verifies the account and checks access to course `u4fvf1rm9v2e`. After approval, the application displays course and contest information returned by the official client. The Global Leaderboard ranks students by the total questions they solved on reviewed assignment leaderboards. See [integration details](docs/INTEGRATION.md) and [ranking methodology](docs/RANKING.md).

## Run and connect locally

Use an Apple Silicon Mac and Node.js 22.13 or newer. From this directory:

```sh
npm ci
npm run db:generate
npm run dev
```

Open [the local application](http://127.0.0.1:3000). Select **Connect to Newton School**, copy the verification code, then use **Open Newton School activation**. Enter and approve the code on Newton School and return to the application. It checks the result automatically. The application is designed for one local OS user, binds to loopback by default, and stores the official client's credentials in a restricted local directory. To transfer an authorized file or run an authorized contest marks feed, start the worker in a second terminal.

```sh
npm run worker
```

SQLite is created automatically after verification. The default path is `data/newton-live.sqlite`. The official Newton School client's credential directory is `data/newton-official`; keep it private and outside backups shared with others. The vendor supplies the supported local binary. It can be overridden using `NEWTON_MCP_BIN` for a separately installed compatible official client. The dashboard and JSON data endpoints relock on disconnection, expired authorization, or failed course verification.

## Deploy privately

1. Provision a PostgreSQL database and configure the web and worker processes with the same environment. Use [.env.example](.env.example) as a reference. Set `DATA_MODE=private`, `DATABASE_URL`, a random `SESSION_SECRET` of at least 32 characters, and the exact HTTPS `APP_ORIGIN` without a trailing slash.
2. Register authorized course accounts in the `AUTH_USERS` JSON object. Its keys are local account names and its values are the hashes, salts and roles printed by the password utility. Provide a password on standard input to `npm run --silent hash`, or add `-- --admin` to generate an administrator entry. Use a terminal's hidden prompt or a secret manager to pass the password. Each entry has `role` equal to `member` or `admin`. Never use Newton School passwords here.
3. Run `npm ci`, `npm run db:generate`, `npm run db:deploy`, and `npm run build`. Run `npm start` behind your TLS reverse proxy and run `npm run worker` as a separate supervised process. Both processes need access to the same database.
4. Configure `SOURCE_URL` and `SOURCE_TOKEN` only for a provider implementing the verified and authorized data contract. Set `SOURCE_BACKGROUND_SYNC=true` only when the provider allows unattended access. A hosted deployment verifies its configured provider before exposing course data. The personal device login runs only in the local workspace. An authenticated administrator can import an authorized course export once connected.

Use distinct accounts and protect the deployment, database, backups and environment secrets according to the course's institutional access policy. Process-local throttles cover login, authenticated reads, and admin writes. If operating multiple web replicas, enforce a shared request limit at the reverse proxy. The application currently serves one course, with the admin-managed allowlist representing authorized membership. No public hosting is configured.

## Import format

JSON uses `{courseId?, students, contests, results}`. The runtime schema is in [src/model.ts](src/model.ts). Decimal marks and weights accept up to six decimal places. Explicitly identify incomplete contests as `partial` or `pending`.

| Entity | Required fields | Optional fields |
| --- | --- | --- |
| Student | `id`, `name` | `batch` |
| Contest | `id`, `name`, `date` (YYYY-MM-DD), `state` | `max`, `subject`, `source` (HTTP/S URL) |
| Result | `studentId`, `contestId`, `status`, `marks` if scored, and `eligible: true` for an absence | `eligible`, `rank`, `solved`, `seconds`, `submissionStatus` |

Allowed contest states are `complete`, `partial`, `pending`, and `cancelled`. Allowed result statuses are `scored`, `absent`, `not_eligible`, `pending`, and `unavailable`.

CSV uses one row per student and contest. Use `student_id,student_name,contest_id,contest_name,contest_date,contest_state,status` as the base header. Optional columns are `batch,subject,source,maximum_marks,eligible,marks,rank,solved,seconds,submission_status`. For scored rows include the `marks` column; for absent rows include `eligible` set to `true`. IDs remain stable across imports. Exact duplicate input rows are deduplicated. Conflicting rows with the same keys are rejected, and subsequent imports can correct a previously recorded value.

## Verification and storage

```sh
npm test
npm run typecheck
npm run build
```

The storage layer maintains normalized relational tables, job records, and immutable result snapshots supporting comparable recalculation. The UI loads the current roster and results and the preceding dataset for rank movement. A student profile loads up to 30 earlier snapshots. Displayed tables are paginated. This is designed for course-sized cohorts. Benchmark memory and payload size on your expected data before a larger deployment.

## Selected-student contest review

The connected local dashboard can display a private `data/tracked-results.json` review of peer standings. The overall view is the starting point. Filter by course, semester, or subject; select the comparison reference and visible students; and choose the rank-gap threshold. A shared contest counts only when both students have a verified rank on that exact leaderboard. The detailed rows retain source links and distinguish checked leaderboards from unavailable ones.

On this device the Friday review is scheduled for 3:00 p.m. India Standard Time. The job uses the official assignment catalog to find new completed contests and opens the portal’s individual assignment leaderboards in the signed-in browser. It never substitutes a quiz score, XP, or a zero for an absent leaderboard entry. The scheduled job needs access to the local device, the signed-in browser, and the approved Newton School client. The private review and credentials are excluded from the application archive.

## Hosted student connection and Friday refresh

The student entry is `/connect`. The hosted administrator uses `/admin` and the existing account. Set `NEWTON_DEVICE_CLIENT_ID` to the public Newton School device client identifier to enable the code flow. The student approves the code on Newton School. The server keeps the OAuth access token in memory for the approval request, checks the student's identity and enrollment with Newton, and issues a separate member session for `/my-standings`. The Newton access token is never returned to the browser or saved.

Verify real sign-in with an authorized student and check restricted routes before exposing the student entry to people without Vercel project access.

Friday refresh expects a complete versioned dashboard export from a verified HTTPS assignment feed. The service account needs read access to every required published assignment leaderboard. The job rejects stale reviews and protects complete standings already in storage. It discards unauthorized requests. Configure the feed URL, its credential, and `CRON_SECRET` before registering the Vercel Schedule. Add this property to `vercel.json` when the feed is verified:

```json
{
  "schedules": {
    "friday-newton-assignments": {
      "schedule": "0 15 * * 5",
      "timezone": "Asia/Kolkata",
      "path": "/api/friday-refresh",
      "requestMethod": "POST"
    }
  }
}
```

The **Global Leaderboard** uses complete, reviewed assignment leaderboards. It supports overall, semester, and subject scopes. Total questions solved is the sole basis for rank. A verified original and re-contest count once per student, using the highest published solve count across their attempts. A student with only an original result keeps that result. Retake entries without a confirmed original stay outside solve totals until they can be matched. Equal totals share a rank. Rankings apply to students with a published row in the selected scope. Search preserves their class standing. The Compare Students view uses the same scope and can add any student with a published result. It reports rank gaps only on boards where both students appear. Student Analytics and Assignment Contests link to the underlying records.

The Friday review checks every page before counting a board in the all-student rankings. Use `scripts/weekly-tracked.ts apply-full <board-file>` for a verified review to update both the complete standings and the tracked four-student summary. Local reviewed student rows are stored in `data/full-standings.json` and excluded from the distributable archive.

## Vercel viewer

The deployment serves the browser-based viewer when Vercel sets `VERCEL=1` or the project sets `DEPLOY_SNAPSHOT_MODE=true`. It uses the same leaderboard, re-contest scoring, and comparison views as the local dashboard.

On the connected local app, open **Data Synchronization** and select **Download private snapshot**. Open that JSON file in the hosted viewer. The viewer reads it in browser memory and clears it when you close or refresh the tab. The local Friday data collection produces the results for new snapshots. The Vercel project receives the application files and does not require the local SQLite database, Newton School login, or student data.

Use the checked-in `vercel.json` to build with Prisma client generation. The `.vercelignore` file excludes local results, database files, and environment files.
