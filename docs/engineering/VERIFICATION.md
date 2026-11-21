# Monorepo migration verification

## Shared membership configuration — November 21, 2026

Third approved task, delivered independently for review. Pricing now has Parking
and Membership line tabs. Admins configure exactly one membership fee, dynamic
fixed-day period and shared Free/fixed/percentage benefit. Previous settings,
actors and timestamps remain in version history. Updates reject stale versions;
transactions and a singleton database constraint protect concurrent creation.
No settings are seeded and no deletion endpoint is exposed.

| Check | Result |
| --- | --- |
| Root tests with real PostgreSQL | 155 Python tests passed, including all prior 112 and 43 membership-configuration cases; 20 frontend unit tests passed |
| Benefit arithmetic | Free, fixed-discount zero floor, once-per-visit application, integer percentage boundaries and exact upward rounding passed; Rp10,001 less 10% returns Rp9,001 |
| Permissions/concurrency | Admin-only read/write/history, session/CSRF/origin checks, invalid inputs, no-op/stale saves, competing initial/updated settings and singleton enforcement passed |
| Browser suite | All 96 passed at desktop, 638px app pane and mobile, including 12 membership-settings cases and prior parking/vehicle/account/inspection coverage |
| UI behavior | Fee/period/all benefits, value clearing on benefit changes, native validation, error retry, conflict reload, history pagination, disabled saves, keyboard tabs and session-loss late-response handling passed |
| Root build, lint, typecheck, OpenAPI drift | Passed |
| Migration | Upgrade, metadata drift, downgrade/re-upgrade and retained parking records passed in isolated schemas; final singleton migration checked again after removing unnecessary ID autoincrement |
| Configured application database | Upgraded to `777cab2cd695`; existing account/vehicle/parking counts preserved; no seeded settings or schema drift |
| Real built-app smoke | FastAPI + dedicated PostgreSQL: existing parking default preserved, shared settings create/reload/update/history, logout, API 401/404 and absence of browser errors passed |
| Visual review | Desktop/app-pane/mobile screenshots inspected; same neutral surfaces and ruled forms retained; no viewport overflow |

The dedicated smoke database and its temporary records were removed afterward.
This task tests configuration and reusable benefit arithmetic. Membership
enrollment, renewal, paid validity, eligibility, entry-time snapshots and cash
payments remain unimplemented. No existing payment/visit records are claimed to
have been tested. Physical hardware and recognition accuracy were not revalidated.

## Parking pricing — November 21, 2026

Second approved task, delivered independently for review. Added named flat and
arbitrary minute/hour duration rules, one explicitly selected default for all
vehicles, versioned edits, retained terms and actor/time history, and an exact
started-block calculator. Management is admin-only. The current default is
readable by authenticated operators. No sample rules or default are seeded.
Visits, membership, discounts, checkout and cash payments remain separate work.

| Check | Result |
| --- | --- |
| Root tests with real PostgreSQL | 112 Python tests passed, including all prior 77 and 35 pricing cases; 20 frontend unit tests passed |
| Pricing rules | Flat/zero amounts, arbitrary 17-minute and hour blocks, minimum one block, exact and one-microsecond-over boundaries, negative elapsed time and invalid inputs verified |
| Permissions and concurrency | Admin/operator, origin/CSRF/session checks, stale versions/defaults, simultaneous edits, competing defaults and database uniqueness constraint passed |
| Browser suite | 84 passed at 1440×1000, 638×830 and 390×844; includes 15 pricing cases with mocked APIs |
| Layout follow-up | All 15 pricing cases passed after fixing long-name overflow; keyboard controls, validation, error recovery, pagination, single-save controls, session clearing and retained history checked |
| Root build, lint, typecheck, OpenAPI drift | Passed |
| Migration | Upgrade, metadata drift and downgrade/re-upgrade verified on isolated schemas; existing vehicle/account records preserved |
| Configured application database | Upgraded to `5172b1bcef4c`; account/vehicle counts preserved; no schema drift or seeded pricing records |
| Real built-app smoke | Real FastAPI + isolated PostgreSQL: sign-in, create duration rule, select default, reload persistence, edit price, previous terms/history, sign-out, protected 401 and API 404 passed |
| Visual check | Desktop/mobile and narrow-window pricing/history screenshots inspected; long supported names fit the viewport; neutral white content surfaces preserved |

The temporary smoke account and rules existed only in a dedicated verification
database, removed afterward. The reusable calculation works on supplied terms;
entry-time snapshots and actual checkout will be integrated with parking visits.
Physical hardware, representative recognition accuracy and real payments were
not exercised. Historical results below retain their original scope and counts.

## Vehicle records — November 21, 2026

First approved parking-demo task, delivered separately for user review. Added
authenticated registration, optional customer names for regular visitors,
normalized unique plates, search/pagination, versioned name edits, admin-only
plate corrections with required reasons, and retained actor/time/before-and-after
history. No deletion, membership, pricing, visit or payment functionality is added.

| Check | Result |
| --- | --- |
| Root tests with real PostgreSQL | 77 Python tests and 20 frontend unit tests passed; includes all prior tests and concurrent duplicate/stale vehicle writes |
| Browser suite | 69 passed across 1440×1000, 638×830, and 390×844 with mocked APIs; includes 12 vehicle cases |
| Keyboard follow-up | Three correction/history cases passed after adding row-action focus restoration on drawer close |
| Build, lint, typecheck, OpenAPI drift | Passed from the repository root |
| Vehicle migration | Additive upgrade, metadata drift, downgrade/re-upgrade, and retained accounts verified in isolated PostgreSQL schemas |
| Configured application database | Upgraded to `336fb7ec53cc`; account count preserved and metadata drift check passed; no smoke users or records added there |
| Real built-app smoke | FastAPI serving the build, real PostgreSQL login, registration, persistence after reload, correction, history, search, logout, protected 401s and unknown API 404s passed |
| Layout | Desktop/mobile screenshots of records and correction/history drawers inspected; no page overflow; existing white body/login panels preserved |

The real smoke used only a dedicated temporary verification database. Its account
and records were removed with that database afterward. Mocked browser checks do
not prove recognition accuracy. Physical camera/Arduino behavior, parking fees,
membership, cash checkout and departure remain outside this task. Historical
verification sections below retain the counts and limitations from their dates.

Verified locally on November 17, 2026, using macOS Apple Silicon, Node 22.22.1,
npm 10.9.4, uv 0.9.11, and Python 3.12.12.

| Check | Result |
| --- | --- |
| `npm ci` | Passed; workspace lockfile matches manifests |
| `uv lock --check` | Passed |
| `uv sync --locked` | Passed after retrying a large-wheel timeout with `UV_HTTP_TIMEOUT=180` |
| `npm run build` | Passed |
| `npm run lint` | Passed for web and API/vision/tests |
| `npm run typecheck` | Passed TypeScript checks and Python compilation |
| `npm test` | 33 Python tests and 11 frontend unit tests passed in the locked environment |
| `npm run api:types:check` | Passed; frontend types match the exported OpenAPI schema |
| `npm run test:e2e` | 21 cases passed at desktop, 638px app-pane, and phone sizes with fake camera input and mocked API responses |
| `npm run dev` | Frontend, API, proxy, sensor status, degraded health, and upload validation verified over HTTP |
| `npm start` | Built HTML, JS/CSS assets, sensor API, degraded health, and API 404s verified over HTTP |
| Built-app browser smoke | Desktop/mobile rendering, missing-model feedback, viewport fit, and absence of page errors verified against the real FastAPI server |
| Runtime imports | OpenCV 4.10.0, Torch 2.15.0, Paddle 3.2.0, PaddleOCR TextRecognition, and Ultralytics YOLO imported successfully |
| Compatibility | All 16 recognition functions outside the constructor and the research camera YAML remain unchanged; constructor defers imports until after asset validation |
| Research files | All eight notebooks retain valid JSON; no training or labeling notebook was executed |

The root Python test task uses `python -m pytest` so repository namespace imports
resolve consistently. The original 20 tests are preserved. Additional API tests
use fake recognition and the sensor tests do not open real serial hardware.

Desktop/mobile screenshots were inspected for the mocked ready empty state and
for the real built application's model-unavailable state. The independent visual
review of the ready empty state and interface source returned **ship** with no
material findings. The mechanical interface scan
returned no findings. Populated results and request errors have browser coverage;
no recognition quality is inferred from the synthetic fixtures.

## npm default

The workspace uses `npm@10.9.4`, native npm workspaces, and a single
`package-lock.json`. The previous package-manager lockfile and workspace YAML
were removed. A clean `npm ci` was verified, including correct placement of
Vitest’s optional DOM environment. The test-only jsdom dependency uses version 28
to match the supported Node 22 runtime. Python dependency management stays on uv.

## Camera-first redesign

The user rejected the original rounded-card dashboard and selected camera/sensor
operation first, built directly in the app. The replacement uses one viewer with
attached controls and a ruled latest-result column. Upload is a secondary source
tab. The camera stops and disarms on source changes; the upload's file input stays
mounted while hidden so browser selection survives returning to the upload tab.

- Build, TypeScript, lint, and all 11 frontend unit tests passed.
- All 21 browser cases passed at 1440×1000, 638×830, and 390×844. New assertions
  cover file preview/retention, source-switch camera cleanup/disarming, and keeping
  Start camera and the latest-result heading within the initial viewport.
- Empty and populated fixture screenshots cover all three sizes. Populated shots
  use Chrome's synthetic camera pattern and mocked OCR, not real vehicle evidence.
- Visual review required two corrections: move plate answers before captured-frame
  evidence on phones, and protect live labels with an opaque backing. Both were
  scored resolved against recaptured screenshots. Six affected camera/viewport
  checks passed after the corrections. Camera-stop accessibility naming and
  replacing a selected upload after an earlier result also passed targeted
  checks at all three widths.
- The recognition API and physical sensor protocol were not changed by this work.

## Remaining limits

- The model files subsequently became available: all four runtime files match
  their manifest hashes, both engines load on CPU, and real detector/API inference
  passes a blank-frame smoke check. Plate recognition accuracy and representative
  processing latency have not been measured.
- Physical webcam behavior, Arduino/HC-SR04 calibration and reliability, serial
  reconnection under hardware failures, and GPU training were not checked.
- The existing sensor protocol has only an increasing counter. Restart recovery
  detects an observed counter decrease; it cannot identify a restart whose counter
  overtakes the old value between polls. Add server identity if that protocol grows.
- The isolated YOLO/CUDA training instructions were retained; their GPU pins and
  driver compatibility were not validated on this Mac.
- The original migration did not include authentication. Invitation-only accounts
  and PostgreSQL were added subsequently, as recorded below. Parking sessions,
  IP-camera ingestion, and barrier control remain unimplemented.


## Invitation-only accounts — November 19, 2026

Added PostgreSQL-backed admin/operator accounts, Argon2 passwords, opaque cookie
sessions, one-time invitations and password resets, account activation and role
changes, CSRF/origin enforcement, and persistent login throttling. The initial
admin and server-side recovery commands are interactive; no default application
credentials are created. Inspection APIs and detailed health now require a
session. `/health/live` is public.

| Check | Result |
| --- | --- |
| Python tests | 56 passed, including all prior 33 and 23 authentication cases; real PostgreSQL with an isolated random schema |
| Frontend unit tests | 19 passed, including request cancellation, cross-account cache clearing, delayed camera encoding, and preserving public previews during session checks |
| Browser tests | 51 passed across 1440×1000, 638×830, and 390×844; mocked API and synthetic camera input |
| Build, lint, typecheck | Passed from the repository root; user-management code is loaded separately |
| OpenAPI drift check and uv lock check | Passed; schema export does not connect to PostgreSQL or initialize models |
| Migrations | Upgrade, metadata drift check, downgrade, and re-upgrade passed in an isolated test schema |
| Docker PostgreSQL | 56 Python tests passed against cached PostgreSQL 17.7 Alpine; Compose health check, initial migration, schema drift check, and migration-state persistence after restart passed |
| Built application / `npm start` | Real browser sign-in, admin invitation creation, sign-out, acceptance, operator sign-in, role restriction, and account navigation passed with real FastAPI and PostgreSQL |
| Development / `npm run dev` | Same real browser account flow passed through Vite's API proxy |
| Production settings | Secure-cookie behavior tested; production configuration disables OpenAPI and interactive API docs and rejects non-HTTPS origins |
| Layout and keyboard | Inspected login, invitation, and admin screenshots; phone records keep identities beside their controls; keyboard sign-in and existing inspection navigation passed |

The live smoke check caught and fixed a session-check race that could remove an
active public invitation-preview query. Unit and browser regression tests cover
the delayed response order. Temporary browser accounts were created only in a
dedicated verification database and removed with that database after checking.
No real installation admin, passwords, or environment file were created.

API tests require an explicitly supplied `TEST_DATABASE_URL`; without it, database
integration cases are skipped. Tests create their own schema and never infer
the application database URL. Initial checks used the installed PostgreSQL
service while Docker was unavailable. After Docker started, the Compose service
was verified with the cached `postgres:17.7-alpine` image, a temporary project and
volume, and an isolated loopback port. All 56 Python tests passed against that
container, and the migration revision survived a container restart. Temporary
containers, networks, and volumes were removed after verification. The configured
`postgres:17` image could not be downloaded because Docker could not resolve
`registry-1.docker.io`; its exact image variant remains unverified.

The built-app smoke used a deliberately missing detector path to avoid loading
recognition runtimes. This work does not revalidate model accuracy or physical
camera/Arduino operation. A deployed HTTPS reverse proxy and real TLS session
were not tested. Deployments must configure the actual HTTPS origin and trusted
proxy addresses.


## Sidebar navigation — November 19, 2026

Replaced header account links with a shared left navigation containing Inspection,
admin-only Users, Account, and Sign out. The 208px sidebar stays visible at desktop
widths (1024px and above). Smaller windows use a Menu button and a Radix-backed
shadcn Sheet drawer. Public authentication/link pages keep their standalone header.

- Build, lint, TypeScript checks, and all 19 frontend unit tests passed.
- All 57 browser cases passed across desktop, app-pane, and phone sizes. New checks
  cover active destinations, keyboard drawer operation, Escape/focus restoration,
  navigation closing the drawer, and resizing to desktop releasing the modal.
- Existing browser checks still cover upload results, camera cleanup on navigation
  and session loss, sensor arming/restarts, and prevention of overlapping analysis.
- Desktop and mobile navigation screenshots were inspected using mocked account,
  health, and recognition data. Camera checks use synthetic browser input.
- Backend behavior and physical hardware were not revalidated for this navigation
  change; prior database and API verification remains recorded above.
