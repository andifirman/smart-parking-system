# Monorepo migration verification

See [PRK-18 software MVP acceptance](MVP_ACCEPTANCE.md) for the latest simulated
lane results, per-criterion evidence and reproduction steps.

## PRK-7 · Pending entry authorization

All 218 Python tests passed with isolated PostgreSQL schemas, including
13 [entry tests](../../tests/test_entry.py). The web build, TypeScript,
ESLint, Ruff, OpenAPI drift, Alembic metadata checks, 27 web unit tests and
24 Parking Operations browser cases passed.

- Two independent Chrome instances signed in to the built application and
  submitted different attempts for the same normalized plate. FastAPI returned
  one authorization and one conflict. PostgreSQL stored two attempts, one
  pending visit and one transition without registering the unknown vehicle.
  A retry returned the original result with no second opening permission.
- Tested replay after departure, conflicting reuse of a request ID, concurrent
  retries, all four open states, stale corrections, missing default rates,
  unavailable benefits, inactive memberships and commit failure.
- Migration `189c18a4280c` preserved an older visit and blocked rollback
  after a new entry check. The application database was left untouched.

This covers software authorization. Physical passage, barrier control and
billing were outside this check.

## PRK-6 · Parking operations and plate review

All 205 Python tests passed with isolated PostgreSQL schemas, including 13
[operations tests](../../tests/test_operations.py). All 27 web unit tests and
153 browser cases passed, including 18 [operations cases](../../apps/web/e2e/operations.spec.ts)
across desktop, a 638px pane and mobile. The production web build, TypeScript,
ESLint, Ruff, OpenAPI drift and Alembic metadata checks passed.

- Verified retry limits, conflicting reads, stale submissions, simultaneous
  reviews, session revocation during inference and rollback protection.
- Exercised keyboard controls, cancellation, a second sensor event, camera
  cleanup, manual verification, denial and exit holds. Repeated the 39 capture
  and operations cases after giving two fixture detections distinct IDs.
- Tested the built client with FastAPI, a temporary PostgreSQL database and
  synthetic webcam and recognition data. After logout the database retained
  the original read, corrected entry and manual exit, with no visit created.

The application database was unchanged. Physical cameras, sensor calibration,
model accuracy and passage control were outside this verification.

## PRK-5 · Parking visit persistence

A dedicated PostgreSQL database with temporary test schemas passed 192 Python
tests, including 11 [visit tests](../../tests/test_visits.py). All 26 web unit
tests, Ruff, web type checking, OpenAPI drift and Alembic metadata checks passed.

- Exercised the seven legal transitions, rejected every other state and command
  pairing, and verified that sign-out leaves the visit intact.
- Raced normalized plate reservations, vehicle IDs, duplicate references,
  passage confirmations and competing checkout transitions. Replays returned
  their original event after later state changes.
- Rolled back registration, its audit record and activation together. Downgrade
  and re-upgrade preserved staff access, vehicles, the default rate, membership
  settings and receipts. Downgrade refused to drop populated visit history.

The write tests call the internal service with verified commands. They exercise
state changes only. They do not verify actual passage, calculate invoices,
collect cash or operate a barrier. The application database was left unchanged.

## Explicit webcam Entry/Exit capture preparation — November 21, 2026

First M4 task, delivered separately for review. The Camera source now has explicit
Entry/Exit selection using the official shadcn/Radix single ToggleGroup. The
selected direction stays with its analysis and the local plate-review form.
One detection prefills the form; multiple detections require selection/manual
input. Staff can correct or type plates without camera/model availability, with
syntax validation and normalization matching vehicle records. Original model
text, statuses, confidence, crops and timing remain visible.

Mode changes retain the live preview, disarm sensors, clear drafts/results and
abort pending requests. Generation checks discard stale camera encoding and
responses; an older request cannot clear the busy state of a newer capture.
Source changes, camera close, navigation and session loss release/cancel the
appropriate camera/analysis state. Existing upload and optional sensor workflows
remain covered. No Arduino or synthetic sensor event is required to capture.

| Check | Result |
| --- | --- |
| Root tests | 181 Python tests passed against isolated real PostgreSQL schemas; all 26 frontend unit tests passed, including three new cancellation/context cases |
| Full browser suite | 135 passed across desktop, 638px app pane and mobile; includes 21 new capture-mode cases and all prior 114 |
| Mode/review behavior | Keyboard arrow/space selection, explicit direction labels, manual/corrected normalization, invalid plates, no detections, unavailable recognition and multiple-plate selection passed |
| Lifecycle/concurrency | Mode/source changes during analysis, cancelled encoding, ignored old responses, overlap prevention, sensor disarming, navigation/session cleanup and track release passed |
| Root build, lint, typecheck, OpenAPI drift | Passed; no endpoint/schema or dependency changes required. Official ToggleGroup/Toggle components reuse installed Radix; shared variant export follows the existing lint convention |
| Built FastAPI serving | Current index and referenced assets served successfully; protected API 401 and unknown API 404 preserved |
| Visual review | Desktop/app-pane/mobile inspected; neutral white panels, ruled review form and original evidence retained; no horizontal overflow. Design scan produced typography advisories for existing documented sizes and the upstream Toggle small variant; no visual redesign introduced |

The new form prepares a plate locally and explicitly says that no parking visit
is recorded. Automatic entry, persisted visits, billing, checkout, payment and
departure remain separate tasks. No database migration or demo records were
added for capture modes. Browser footage and recognition responses were synthetic;
physical webcams, Arduinos and real recognition accuracy were not revalidated.
Changes remain uncommitted. Stop for user review before the next M4 task.

## Membership enrollment, renewal and cash recording — November 21, 2026

Fourth approved M3 task, delivered separately for review. Added the staff
Memberships screen and authenticated enrollment/renewal, lookup and history APIs.
One membership belongs to one stable vehicle ID. Enrollment requires a name and
records the full configured cash fee (or no-payment settlement for zero), vehicle
registration/name audit, membership validity and receipt in one transaction.
Admins suspend/resume with confirmation, actor/time and optional reason.

| Check | Result |
| --- | --- |
| Root PostgreSQL tests | 181 passed: all prior 155 plus 26 membership-operation cases |
| Frontend unit tests | 23 passed; added retained-payment/session-isolation/storage-failure coverage and sign-out cleanup |
| Full browser suite | 114 passed on desktop, 638px app pane and mobile; includes 18 membership-operation cases |
| Focused browser follow-up | All 18 membership cases passed after clarifying mobile expiry labels, correcting the mock's post-renewal preview periods and adding payment date filters; all 26 membership API cases passed again |
| Financial integrity | Same-reference sequential/concurrent replays return one immutable receipt; competing references cannot duplicate enrollment/renewal; a failed transaction rolls back vehicle, membership and receipt together |
| Dates/status | Jakarta midnight boundaries, inclusive day one, active/expired extension rules, suspension without paused expiry, renewal retaining suspension and expired resume passed; inclusive payment-date filters, reversed ranges and maximum date checked |
| Validation/permissions | Full payment confirmation, no partial/card/backdated overrides, required member names, stale pricing/vehicle/member/day checks, operator/admin/CSRF/origin rules and protected history passed |
| Snapshot/identity | Paid fee/period/benefit/actor/plate/name retained after settings or vehicle corrections; a member's customer name cannot be cleared |
| Root build, lint, typecheck, OpenAPI drift, uv lock | Passed; timezone data declared directly for portable IANA Jakarta dates |
| Migration | Additive upgrade, metadata drift, downgrade/re-upgrade and retained preexisting configuration/vehicles passed in isolated schemas |
| Configured application database | Upgraded to `42c365c27a8a`; previous record counts preserved; no members or payments seeded |
| Real built application | Real FastAPI/PostgreSQL admin configuration, operator cash enrollment/renewal, exact receipt replay, reload persistence, admin-only suspension/resume, renewal while suspended, immutable histories and API 401/404 passed |
| UI and recovery | Desktop/mobile/narrow-window screenshots inspected; keyboard checkbox/forms and status confirmation, filters/pagination, lost-response recovery after refresh, no duplicate collection, and private retry-state removal on sign-out passed |

The real smoke used synthetic cash declarations and temporary accounts in a
dedicated verification database, removed afterward. No money was transferred and
no installation users or pricing settings were replaced. UTC receipt serialization
was normalized after tests exposed different PostgreSQL timezone offsets on a
new response versus a replay; exact receipt comparisons now pass.

An uncertain attempt is retained only within the same browser tab/session. After
sign-out, session replacement or closing the tab, staff must review payment history
before recording another transaction. Server idempotency and immutable receipts
remain authoritative. Browser site storage is required before submission.

Parking visits, entry-time benefit snapshots, parking checkout and parking cash
payments remain unimplemented. Hardware, recognition accuracy, real cash-drawer
operation and deployed HTTPS were not revalidated by this membership task.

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
