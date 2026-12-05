# Newton School integration

The local application invokes Newton School’s [official read-only MCP client](https://www.npmjs.com/package/@newtonschool/newton-mcp) version 0.3.2. The **Connect to Newton School** button launches its official device login, shows the vendor-issued verification code, and directs approval to the [Newton School activation page](https://my.newtonschool.co/mcp/activate). Only the official client handles its credentials. The app uses the client’s `list_courses` response to confirm enrollment in `u4fvf1rm9v2e` and queries `get_assignments` for contest information after access is confirmed. The dashboard and API withhold course data during approval and after loss of access.

The signed-in [Past Contests page](https://my.newtonschool.co/course/u4fvf1rm9v2e/past_contests) exposes assignment and quiz contest catalog entries and question-level information. Newton School’s period-based course leaderboard ranks by XP, which includes activity beyond contests. The published client has no tool for all participants’ marks and eligibility in an individual contest. The application uses an authorized contest marks provider or a validated institutional export to populate ranking calculations.

## HTTP adapter contract

Configure a fixed HTTPS `SOURCE_URL` and a server-side `SOURCE_TOKEN`. The worker sends `Authorization: Bearer …`, refuses redirects, and applies timeouts and size limits. Scope the service identity to read the authorized course roster and results. The adapter appends these paths to the configured base URL.

| Path | Request | Response |
| --- | --- | --- |
| `contests` | `courseId`, optional `since` and `cursor` | `{ items: Contest[], next?: string, checkpoint?: string }` |
| `results` | `courseId`, `contestId`, optional `cursor` | `{ items: { student: Student, result: Result }[], next?: string }` |

Return stable IDs and use opaque cursors or a durable change cursor. The initial discovery must enumerate the historical catalog. Incremental discovery must report every revised, new, cancelled or still-incomplete contest. Result pages for each returned contest represent authorized changes or full results, with explicit state for corrections, absences, eligibility and withdrawals. Include all authorized students through explicit roster entries such as pending or unavailable results. An omitted student-contest cell stays unknown. Empty successful results can be valid. A failing contest page discards that contest's new rows, retains older observations visibly as historic, flags the contest as partial, and prevents checkpoint advancement. The next sync retries. HTTP 401/403 requires renewed authorization. HTTP 429 or transient server errors are retried with bounded backoff. Never adapt a shared credential that is wider than the operator's authorized scope.

The application consumes first-party exports or a provider-operated bridge only after access and field semantics have been verified. No endpoint in this contract is a Newton School endpoint.

## Roll Call reference

Roll Call’s public login generated a short code, directed approval to Newton School’s activation page, and showed a waiting state. The dashboard uses the corresponding official Newton School client. Roll Call’s client identity and attendance endpoints are separate from this application. [Roll Call](https://roll-call-drab.vercel.app/) · [Newton School’s device approval guide](https://medium.com/newton-school/newton-school-mcp-ask-your-ai-about-courses-schedule-progress-32a03cecc3f2)
