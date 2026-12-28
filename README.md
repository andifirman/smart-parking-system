# Smart Parking System

A local license-plate inspection application with image uploads, webcam captures,
YOLO detection/segmentation, PaddleOCR recognition, and an optional Arduino
vehicle-presence trigger. `ACCEPT` is a recognition result, not permission to enter.
Email/password access is invitation only, with admin and operator roles stored in
PostgreSQL. Staff can register vehicles, search plates and customer names, and
review audited corrections. Admins can manage flat or duration-based parking
rates and select one default, plus a shared membership fee, day-based period and
parking benefit. Staff can enroll and renew memberships with full cash recording,
validity dates, suspension and payment history. Parking operations validates
entry and matches exit plates to open visits. Development supports simulated
passage, cancellation and timeout.
Staff can confirm checkout, cancel a verified unpaid bill and record parking
receipts for full cash or a zero balance. In development, operators can
simulate the exit barrier and confirm departure. RTSP and physical barrier
control remain future work.

The [product requirements](docs/product/PRD.md) distinguish today's features
from the software MVP and its acceptance criteria. The proposed
[architecture specification](docs/architecture/ARCHITECTURE.md) covers the visit
lifecycle, transaction boundaries, lane safety and deployment stages.

## Monorepo

```text
apps/
  api/                 FastAPI application and sensor bridge
  web/                 React + Vite + TypeScript inspection workspace
packages/
  vision/              Installable parking_vision library and research camera config
ml/
  notebooks/           Research, labeling, training, and evaluation notebooks
  training/            Dataset, training, and evaluation scripts
  weights/             Local runtime model artifacts (ignored)
  experiments/         Generated training artifacts (ignored)
firmware/arduino/       Vehicle sensor firmware and barrier placeholder
infrastructure/scripts/ Model packaging and OpenAPI export
```

Frontend: TanStack Router and Query, Tailwind CSS v4, official shadcn components
with Radix primitives. npm workspaces and Turborepo coordinate application tasks;
uv manages the root Python environment and editable vision workspace member.
SQLAlchemy, Psycopg, and Alembic manage persistence and migrations.

## Setup (Windows, macOS, Linux)

Install Git, [Node.js](https://nodejs.org/) **22.12+** (Node 22 LTS recommended),
[npm](https://docs.npmjs.com/) **10+** (included with Node.js), and
[uv](https://docs.astral.sh/uv/getting-started/installation/).
The committed `.python-version` selects Python **3.12**, which uv can install.

From the repository root:

```sh
npm ci
uv sync --locked
```

When switching from the earlier setup, remove the generated `node_modules`
directories at the repository root and under `apps/web` before running `npm ci`.
The workspace now uses `package-lock.json` as its JavaScript dependency lockfile.

The first Python sync downloads substantial ML dependencies. `uv.lock` locks
runtime, development, and optional notebook dependencies; default sync installs
runtime and development dependencies. Python 3.14 is not supported by this setup.
PaddlePaddle 3.2.0 provides wheels for Apple Silicon macOS and supported Windows/
Linux targets; an Intel Mac needs a supported Linux runtime for recognition.

Copy `.env.example` to `.env` and configure any model-path or sensor overrides.
Leave `ARDUINO_PORT` empty when no Arduino is attached. Never commit `.env`.

## Database and first administrator

Configure `DATABASE_URL` for PostgreSQL and `APP_ORIGIN` for the exact browser
origin, without a trailing slash. Use `http://127.0.0.1:5173` for development or
`http://127.0.0.1:8000` for the built application. Use that hostname consistently;
`localhost` and `127.0.0.1` are different origins. The API validates settings and
checks the account tables at startup; schema export and frontend builds need no
database connection.

Use an existing PostgreSQL instance, or start the optional local database after
setting `POSTGRES_PASSWORD` in `.env` and the matching password in `DATABASE_URL`:

```sh
docker compose --env-file .env -f infrastructure/docker/compose.yml up -d
uv run alembic upgrade head
uv run python -m apps.api.app.manage create-admin
```

The administrator command prompts for email, display name, and password. It only
works before any accounts exist. Passwords are prompted without echo and are
never command-line arguments. There are no default credentials or public signup.
The optional database binds only to loopback and keeps data in a Docker volume.
Do not remove the volume to upgrade the application.

After signing in, open **Users** to create an invitation, select its role, and
copy the one-time link. Share it privately with the named recipient. It expires
after 72 hours; only possession of the link is checked, with no email delivery or
mailbox-verification service. Replacing an invitation invalidates its earlier
link. The recipient sets their display name and password, then signs in.

Admins can change roles, deactivate/reactivate accounts, revoke invitations, and
create one-hour password-reset links. Disabled accounts cannot sign in or reset
passwords. The last active admin cannot be disabled or demoted. Account deletion
and email changes are unavailable. Account actions preserve recognition semantics:
`ACCEPT` still never authorizes vehicle entry.

Users can change their own password from **Account** in the sidebar. On smaller
screens, open **Menu** to reach Inspection, Vehicles, Memberships, Account, Sign out,
and admin-only Pricing and Users. Password
changes and completed resets revoke every session for the account. Deactivation
and role changes also revoke sessions immediately. If the only admin loses their
password, a trusted server operator can recover an existing active account:

```sh
uv run python -m apps.api.app.manage reset-password
```

### Vehicle records

After updating an existing installation, run `uv run alembic upgrade head` before
starting the API. The vehicle migration adds tables and preserves existing accounts.

Open **Vehicles** (`/vehicles`) to register a plate and an optional customer name.
Spaces and hyphens are removed and plates are capitalized; duplicate normalized
plates are rejected. Search by plate or customer and browse 25 records per page.
Both staff roles can register vehicles and update names. Only admins can correct
a registered plate, and a reason is required. **History** retains the original
registration and changes with the actor, timestamp, and before/after values.
Conflicting edits are rejected so another staff member's update is not overwritten.
There is no record deletion. Registration alone does not create a parking visit
or membership and does not authorize entry.

Session cookies are HttpOnly and SameSite=Lax, with a 12-hour absolute lifetime.
Production requires `APP_ENV=production`, an HTTPS `APP_ORIGIN`, and HTTPS at the
browser (normally through a reverse proxy); cookies then use Secure. Keep the API
on loopback behind that proxy. Configure Uvicorn's trusted proxy addresses for
your actual proxy so IP throttling uses the correct client address; do not trust
arbitrary forwarded headers. Login attempts are throttled in PostgreSQL after
five failures per normalized email or twenty per client IP in 15 minutes.
Authenticated mutations require the session's CSRF token and the configured
Origin. Detailed health and inspection endpoints require sign-in; the public
liveness endpoint is `/health/live`. Interactive API docs are disabled in
production. There is no authentication bypass flag.

Apply migrations explicitly before starting upgraded code. Back up PostgreSQL
before upgrades. Downgrading a migration can drop its tables and their data.
Restore a verified backup when rolling back populated tables.

### Parking visits

Migration `649967aceb26` adds visits and their event history after the membership
migration. It refuses to downgrade once visits exist. Signed-in staff can read a
visit at `GET /api/visits/{visit_id}`. Visits survive logout and session expiry.

The internal [visit service](apps/api/app/services/visit_service.py) applies the
[seven transitions](docs/architecture/ARCHITECTURE.md#command-contract) in the
caller's transaction. A retry must reuse the same staff identity, request ID
and command data, including the original occurrence time. It returns the
original event even if the visit has advanced. Only one open visit can reserve
a normalized plate or a linked vehicle. Inspection remains diagnostic and
there is no public endpoint for assigning a visit state.

### Parking pricing

Admins open **Pricing** (`/pricing`), then **Parking**, to create named flat or duration-based
rules, edit them, and select **Make default**. One default applies to all vehicles;
saving a rule alone does not make it the default. No prices are seeded on upgrade.
Operators can read the current default through the authenticated API but cannot
manage rates.

Amounts are whole, nonnegative rupiah. Duration rules use a positive whole number
of minutes or hours. Each started block is charged in full, with at least one
block for a recorded visit: Rp5,000 per 6 hours costs Rp5,000 at exactly 6 hours
and Rp10,000 immediately afterward. Flat rates charge once regardless of duration.
Checkout uses the rate and applicable benefit saved at entry.

**History** retains each version's terms, actor and time, including default
selections. Updates reject stale versions; concurrent default selection cannot
create two defaults. Rules and change history have no deletion action. Rate
changes affect only future entries.
Run `uv run alembic upgrade head` before using pricing after an update.

### Shared membership settings

Open **Pricing → Membership** as an admin to set one membership fee, one fixed
validity period in days (such as 45), and one parking benefit shared by every
member: **Free parking**, a **Fixed amount discount**, or a **Percentage discount**.
There are no membership packages or vehicle-specific overrides. No settings are
seeded during migration; the first save creates the shared configuration.

Fees and fixed discounts use nonnegative whole rupiah. Validity uses a positive
whole number of days. Percentage discounts use a whole number from 0 to 100.
Benefits apply once to the regular visit total: fixed discounts cannot make it
negative, and percentages round the final payable amount upward to whole rupiah.
For example, Rp10,001 less 10% becomes Rp9,001. A Free benefit returns Rp0.

Each change preserves its fee, duration, benefit, staff member and timestamp in
**View membership history**. Stale saves are rejected with a reload action.
Use **Memberships** to enroll or renew a vehicle. This configuration screen alone
does not activate memberships or record payments. Enrollment and renewal save
their purchased fee, period and benefit independently of parking visits.

### Membership enrollment and renewal

Both staff roles can open **Memberships** (`/memberships`), find a plate and
review its current status, fee and proposed period. Enrollment requires a customer
name. Existing vehicle records are reused; a new plate and its name are registered
atomically with enrollment. A vehicle has one membership record, with renewals
recorded against the same identity. Member vehicle names cannot be cleared.

For a positive fee, confirm that the full displayed amount was received in cash,
then select **Record enrollment** or **Record renewal**. Amounts, payment method,
dates and actor are not editable. There are no partial payments. A zero fee uses
**No payment required** and records the membership period without a cash receipt.
No membership becomes eligible through an unpaid draft.

Payment date counts as day one. New or expired periods begin on the payment date;
renewing a still-valid period adds the configured days after its existing expiry.
The last day remains valid until midnight in **Asia/Jakarta**, regardless of the
staff browser's timezone. A changed price, vehicle, membership or Jakarta day
requires refreshed details before a new payment can be saved. Fees/durations in
existing receipts are preserved. Eligibility lookup uses current shared benefits
for new entries. Each activated visit keeps its entry-time benefit.

Admins can **Suspend membership** or **Resume membership**, optionally recording
a reason, with confirmation. Suspension stops benefits without pausing expiry;
renewal does not remove suspension. Resuming an expired record does not extend it.
Staff can search/filter memberships, filter immutable payment history by
inclusive Jakarta payment dates, and review actor/reason status history.
Missing, expired or suspended membership receives
regular parking pricing. There is no payment editing, deletion or refund workflow.

Each payment has a unique retry reference. If the response is lost, use **Retry
payment save** without collecting cash again. The exact attempt survives a refresh
in the same browser tab and session; the API returns the existing receipt rather
than recording another payment. Signing out clears private pending data. If the
tab is closed or the session changes after an uncertain save, review payment
history before submitting another transaction. Browser site storage must be
available before payment submission. A receipt appears only after database commit.

Run `uv sync --locked` and `uv run alembic upgrade head` when upgrading. The
membership migration adds tables without changing existing vehicles, pricing or
accounts. IANA timezone data is an explicit runtime dependency for Windows support.

## Develop and run

```sh
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Turborepo starts Vite and
FastAPI; Vite proxies `/api` and `/health` to the API at port 8000. Requests use
relative URLs, so there is no frontend API secret or cross-origin configuration.

For the built, single-address application, first set
`APP_ORIGIN=http://127.0.0.1:8000` in `.env`:

```sh
npm run build
npm start
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). FastAPI serves the build
and assets. Build before starting or restart the API after the first build.
API endpoints remain available without a frontend build and still enforce access
checks; browser routes then return a helpful 503. Unknown API routes remain 404.

| Root command | Purpose |
| --- | --- |
| `npm run dev` | Frontend and API with reload |
| `npm run build` | Type-check and build the frontend |
| `npm start` | Serve the built app through FastAPI |
| `npm run lint` | ESLint and Python Ruff checks |
| `npm run typecheck` | TypeScript and Python compilation checks |
| `npm test` | Frontend unit tests and Python tests |
| `npm run test:e2e` | Mocked Chromium tests on desktop and mobile |
| `npm run api:types` | Generate frontend types from FastAPI OpenAPI |
| `npm run api:types:check` | Check committed API types for drift |

Install Chromium once before browser tests:

```sh
npm exec --workspace @parking/web -- playwright install chromium
```

For a real local API, PostgreSQL and recognition models, run the optional
[software MVP acceptance suite](docs/engineering/MVP_ACCEPTANCE.md).

Default browser tests use fake camera input and mocked API results. They do not require
model weights or attached hardware. The API tests also use fake recognition and a real PostgreSQL database.
The original image geometry tests exercise OpenCV in the real Python environment.

### PostgreSQL integration tests

Set `TEST_DATABASE_URL` to a dedicated PostgreSQL database before running root
checks. Tests create and drop a random schema and run the real Alembic migration
inside it; the database role needs permission to create schemas. The test URL is
never inferred from the application's `DATABASE_URL`.

```sh
TEST_DATABASE_URL=postgresql+psycopg://parking:password@127.0.0.1:5432/parking_test npm test
```

In PowerShell, set `$env:TEST_DATABASE_URL` before `npm test`. Without this
variable, database-dependent API tests are explicitly skipped; geometry, dataset,
sensor, and frontend unit tests still run. Default browser tests mock authentication and
recognition and require no database. `npm run api:types:check` also needs no
running database. To inspect schema drift against the configured database:

```sh
uv run alembic check
```

## Models and recognition

The runtime expects:

```text
ml/weights/anpr/license_plate_yolo11n.pt
ml/weights/anpr/recognizer/inference.yml
```

The recognizer directory must contain the complete exported model, not just its
YAML configuration. Obtain validated models through your model storage or train
and export them locally. Trained model artifacts are not tracked in Git.

After the expected training outputs exist:

```sh
uv run python infrastructure/scripts/package_anpr_models.py
```

Packaging uses the camera-adapted segmentation checkpoint
`ml/experiments/yolo_plate_segmentation/yolo11n_plate_seg_v2_camera/weights/best.pt`
and the recognizer export
`ml/experiments/paddleocr_plate_recognizer/inference_perspective_v3/`.
It writes runtime artifacts and a SHA-256 manifest under `ml/weights/anpr/`.
Only promote a model after evaluating its camera and legacy held-out sets.

The API reports degraded health while models are unavailable. Upload size/type
checks run before inference, and decoded images are processed in memory.
Multipart uploads may use temporary storage. Inspection does not retain a
parking evidence history.
The service loads models lazily, prevents duplicate concurrent initialization,
and serializes inference without blocking sensor polling.

`ANPR_DETECTION_THRESHOLD`, `ANPR_ACCEPT_THRESHOLD`, and
`ANPR_REVIEW_THRESHOLD` can be overridden in `.env`. Thresholds are provisional
and require calibration against representative validation data. Inference uses
CUDA when available, otherwise CPU; this migration does not change model logic.

## Parking operations

After `uv run alembic upgrade head`, open **Parking operations** (`/operations`)
as an operator or admin. Choose **Entry** or **Exit** before capture. Start
the camera and use **Capture plate**, or arm the sensor. A single valid
`ACCEPT` with no conflicting read is ready for validation. **Correct plate**
lets staff verify a different reading against the vehicle.

For an uncertain read, use **Retry same vehicle** only while that vehicle is
still present. The limit is three frames per attempt. Multiple plates,
conflicting results and exhausted retries require operator verification.
If the camera or model fails, type the plate and choose **Verify plate**.
If you cannot verify it, deny entry or put the exit on hold.

An additional sensor event signals another arrival while preserving the
review. Use **Next vehicle** to clear the workspace and disarm the sensor.
Unsaved edits are cleared on navigation or session loss. PostgreSQL stores
the operator, lane, direction, original recognition text, decisions and
confidence values, plus the final plate and its source (`ANPR`, `MANUAL` or
`CORRECTED`) when identified. Frames stay out of the database. Rolling back
migration `c590183ce0c5` with saved attempts requires restoring a backup.

In Entry mode choose **Authorize entry** after checking the plate. The server
checks the saved attempt, default parking rate, eligible member benefit and
open visits. Unknown vehicles and registered nonmembers use regular pricing.
Resolve any conflict before retrying. **Retry entry check** uses the same
reference if the response is lost. A replay returns the original visit
without issuing another opening authorization.

A successful check commits `PENDING_ENTRY` before granting software permission.
In development the same staff account can simulate the outcome. These actions
never move hardware.

- **Vehicle crossed** activates the visit, registers or links the vehicle and
  saves the passage time, default rate, Jakarta membership eligibility and
  applicable shared benefit together.
- **Vehicle reversed** confirms cancellation without registration or a charge.
- **Simulate timeout** keeps entry pending. Check the vehicle's movement
  before choosing a confirmed outcome.

If activation fails, **Retry saved outcome** uses the same reference and any
recorded evidence. **Check current visit** reads the committed state. Missing
terms or a conflicting vehicle identity require admin review. Migration
`067b4ebd5626` leaves historical terms unknown on older visits and blocks
downgrades that would destroy passage evidence or terms.

### Review the visit queue

Use **Visit queue** in the lane toolbar to jump to the records below the
camera without losing the current review. **Open visits** shows the latest
activity first. The **inside** count includes active visits, pending checkouts
and paid vehicles awaiting departure. **Pending entry** is counted separately.
These counts cover the entire site even when you filter or change pages.

- **Pending checkout** shows the frozen amount and payment status. Verify the
  plate in **Exit** before taking any action on a bill.
- **Awaiting departure** shows the settlement and any barrier issue.
- **Exceptions** includes unresolved plate reads, held exits, uncertain
  movement, conflicting records and cash that needs reconciliation.
- **Parking history** lists completed visits and cancelled entries. Times
  are in WIB. An unavailable identity source is never inferred from a plate.

The queue refreshes after lane operations, on focus and every 15 seconds
while visible. Use **Refresh queue** to check immediately. Signing out or
losing the session clears private rows and drafts. A fresh session loads the
committed records without resending any payment or barrier request.

### Resolve an exception

Open **Visit queue**, choose **Exceptions**, then select **Review evidence**.
Check the lane, plate, original OCR reads, time and any earlier decisions.
Record what you checked and why. A second operator can review a saved case
after a restart without taking over another operator's camera draft.

- For a duplicate entry or unmatched exit, compare the physical vehicle with
  the record. **Verify a corrected plate** creates a separate read. Continue
  with that plate and run the normal lane checks again. The original visit
  stays open. **Reviewed reads** retains the decision and original evidence.
- After an interrupted entry, **Apply saved movement** uses the recorded
  crossing time and original terms or the recorded reversal. A timeout alone
  proves neither. Only confirm non-entry if you verified the vehicle did not
  cross. Never substitute the current time for an earlier crossing.
- For a disputed collection or uncertain departure, **Verify in Exit** starts
  a fresh plate check. Reconcile the original payment or confirm the observed
  passage through the existing Exit controls.
- If evidence is missing or inconsistent, **Escalate to admin**. This holds
  the selected read or visit. Only an admin can close a held read or release
  a visit for fresh checks. Completing review never grants passage, adds a
  penalty or changes a settled receipt.

Run `uv run alembic upgrade head` before using these controls. Migration
`61f721db3e6a` blocks rollback when it would discard review records.

Migration `189c18a4280c` preserves older visits without guessing their pricing
category. It prevents a downgrade that would erase recorded entry checks.

### Match an exit

In **Exit** mode, check the camera read or verify the plate manually. Choose
**Find open visit**. Compare the vehicle and registration with the entry
plate, original reads, source, lane and Jakarta entry time where available.

- For an active visit, review the terms saved at entry before checkout.
- For a pending checkout, use the existing checkout reference and check
  payment status before handling cash.
- For a settled visit, verify the settlement event and vehicle. Never collect
  again. If the vehicle returned to parking, hold departure for admin review.
- For a pending entry, missing match, conflicting identity or incomplete
  history, hold the exit and recover the evidence with an admin. Use
  **Correct plate** for an incorrect automatic read and repeat the lookup.

**Recheck visit** refreshes the current state without changing the visit.
A new stay requires a fresh exit attempt. Matching does not create a checkout,
take payment or authorize departure.

### Confirm or cancel checkout

After matching the physical vehicle to its active visit, select **Confirm
checkout**. The server freezes the bill at confirmation. The panel shows
billable time, regular charge, membership discount and whole rupiah due.
**Recheck visit** retrieves the same bill. If the response is lost, **Retry
checkout request** reuses its reference.

Use **Cancel checkout** only after verifying no payment was received or is
pending. Record the reason and confirm the check. The original visit resumes
with its entry time and terms intact. The next checkout has a new reference
and includes all time since entry, including the cancelled checkout period.

### Settle a parking bill

- Rp0 checkouts automatically record `NO_PAYMENT_REQUIRED`. For a Rp0 bill
  frozen before the upgrade, verify the vehicle and choose **Confirm zero
  balance**. The original bill stays intact.
- For a positive total, select **Start cash collection** before taking cash.
  Wait for the full amount checkbox. Other terminals cannot start a second
  collection or cancel the reserved checkout.
- Check that you received the full amount, tick the checkbox and choose
  **Confirm cash received**. If the response is lost, **Retry cash confirmation**
  uses the same reference. **Recheck visit** retrieves the current status.
  Never take cash twice. A cash report can exist without a saved receipt.

The receipt, audit event and `AWAITING_DEPARTURE` transition commit together.
Only the first successful confirmation can authorize exit. Verify the vehicle
and lane before departure. No physical barrier moves and the visit stays open.
Parking receipts are separate from membership payments. Migration
`3e73ebe8a14f` blocks downgrades that would erase receipts or cash reservations.
Migration `be35274cbfa5` protects checkout history.

### Recover an interrupted cash payment

1. After a reload or staff change, check **Parking operations** for a cash
   review warning. Verify the physical plate again in **Exit** and select
   **Find open visit**. The warning alone identifies no customer or vehicle.
2. If a receipt exists, check its amount and vehicle. A repeated lookup
   grants no new opening. If the bill is reserved or cash has been reported,
   compare the original collection with the outgoing cashier and cash drawer.
3. Only when the full amount is accounted for, describe how you checked it,
   tick the confirmation and choose **Reconcile cash received**. This records
   the reviewing operator and reason against the original payment reference.
   Reconciliation leaves the exit on hold for departure review.
4. If cash is missing, disputed or unverified, hold the exit and escalate to
   an admin. A timeout or session change never releases the reservation.

Migration `54d8256bf423` preserves prior receipts and blocks downgrades that
would discard cash reports. Run `uv run alembic upgrade head` before using
the updated API.

### Simulate departure in development

1. In **Exit**, check the settled receipt, vehicle and lane. Confirm that the
   same vehicle is waiting and the lane is safe, then select **Simulate opening**.
2. Use **Simulate barrier fault** or **Simulate timeout** to test recovery.
   The visit stays open and the bill stays frozen. Recheck the vehicle and
   lane before **Retry opening**. If the vehicle returned to parking or its
   position is uncertain, hold the exit for review.
3. Once you verify that the vehicle crossed the exit, choose **Confirm
   departure**. If the response is lost, **Retry departure event** reuses the
   original reference. Only confirmed departure releases the plate for re-entry.

**Billable time** ends at checkout. **Actual time** ends at departure.
Migration `98af3126ad07` stores actual duration and links exit events to plate
reads. It blocks downgrades that would discard this evidence.

## Private parking photos

Run `uv run alembic upgrade head` before starting the API. Migration
`9f0d81e23b46` records capture references, timestamps, checksums and reasons
for missing files. It prevents downgrades that would discard this history.
Use a dedicated persistent `EVIDENCE_DIR` for each database. The default is
`~/.local/share/smart-parking/evidence`. Keep it outside the checkout and
any web server root, owned by the API user with mode `0700`. Back up the
directory and database together and protect the backups as private data.

**Parking operations** saves the original vehicle image and detected plate
crops together under an opaque filename. **Inspection** uploads stay
diagnostic. While a read is uncertain the latest frame and the most recent
frame for each distinct OCR candidate can still be selected. Verification
keeps the newest matching frame, falling back to the last capture for a
correction or an unreadable plate. Unused files are discarded after commit.
A corrected exception shares the original capture and keeps the OCR history.

Use **Review evidence** in the visit queue to compare entry and exit photos.
Exit verification also shows the entry photo. Staff can read images only
through an authenticated review of a linked visit or exception. Admins
handle photos on escalated cases and closed standalone reads. Session loss
clears previews. A missing photo does not reverse a passage or a payment.
Check the vehicle directly and escalate if the evidence is insufficient.

If storage fails, restore access or free space, then run
`uv run python -m infrastructure.scripts.reconcile_evidence` during a quiet
period. This checks file integrity, updates missing reasons, recognizes
restored files and counts orphan files. The scan serializes with capture
writes. Verify the database and directory belong together before adding
`--remove-orphans` to delete abandoned staged files and unreferenced bundles.
This command has no age-based deletion policy.

### Automatic photo retention

Run `uv run alembic upgrade head` for migration `72bd5edc417a`. An admin
can open **Parking operations → Visit queue → Photo retention** and save a
period of 1–36,500 days. The default is 30 days. Changes apply to existing
photos on the next cleanup. Each change records the admin, version and time.

The API runs cleanup at startup and hourly. A day is 24 hours. The cutoff
includes the exact anniversary of the recorded departure or cancellation.
For a standalone exception, count from the recorded correction, recheck
or dismissal. For a denied entry, count from denial. A read without an
explicit resolution or terminal visit has no expiry date. Where a photo is
shared, the latest applicable time wins. Any open visit, unresolved read,
duplicate dispute or admin hold keeps the linked photo protected.

To protect photos after completion or cancellation, open **Parking history**
and use **Review evidence → Escalate to admin**. The visit appears in
**Exceptions**. Releasing the hold resumes the original schedule immediately.
If cleanup won a race with the hold, refresh the review to see what remains.

**Expired** means the database committed the decision and will retry any
failed file deletion on the next pass. Extending the period cannot undo it.
**Missing** means an expected image is unavailable. Use reconciliation after
restoring missing files. Neither status removes OCR, payments, passage events
or review history. Apply the same policy to backup storage separately.

## Inspection camera and Arduino trigger

The workspace opens on the **Camera** tab in **Entry** mode. Choose **Entry** or
**Exit** explicitly, then **Start camera** and grant browser permission. Use
**Capture & analyze** with your built-in webcam; no Arduino is required for this
demo. The selected direction stays attached to that capture. Switching direction
keeps the preview running, disarms the sensor and clears prior results/drafts;
pending analysis is cancelled and late responses are ignored.

Review the returned plate, correct it if necessary, or type a plate manually even
when the camera or recognition service is unavailable. A single detected plate
prefills the field; multiple detections require selection or manual input.
**Use entry plate** / **Use exit plate** prepares the normalized plate locally.
This step does not save a visit, start billing, find an open visit or record exit.
Prepared plates are cleared on a new capture, source/direction change, navigation
or session loss. Original recognition evidence is retained alongside corrections.

The optional **Arm sensor** prototype still supports vehicle triggers. **Stop
camera** and switching to **Upload image** both release the camera, cancel analysis
and disarm the sensor. The latest plate and evidence appear alongside the viewer
on wider screens, or immediately below it on a phone.

For saved images, choose **Upload image**, select a file, and choose **Analyze
plate**. The selected upload remains available when switching source tabs.
Camera access needs localhost or HTTPS. Recognition processes captured still
frames; the live preview does not continuously run ANPR.

Firmware: `firmware/arduino/vehicle_sensor/vehicle_sensor.ino` for Arduino Nano
and HC-SR04. Upload using Arduino IDE with the matching board/bootloader.

```text
HC-SR04 VCC  -> Nano 5V
HC-SR04 GND  -> Nano GND
HC-SR04 TRIG -> Nano D9
HC-SR04 ECHO -> Nano D10
Nano USB    -> Backend computer
```

Set `ARDUINO_PORT=COM3` on Windows or the actual `/dev/cu.*`/`/dev/tty*` serial
port on macOS/Linux, with `ARDUINO_BAUDRATE=115200`. Restart the API after changes.
Stable presence within 35 cm emits one detection; moving beyond 50 cm rearms
firmware. The browser polls every 500 ms and captures each new event while armed.
Events received during recognition are consumed rather than queued. A backend
counter decrease establishes a new baseline. This counter protocol cannot detect
a restart if its counter overtakes the previous value between polls.

**Simulate vehicle** exercises the browser flow without hardware and requires
`APP_ENV=development` plus a signed-in account. Application authentication does
not implement vehicle authorization or make barrier operation safe.

## Research and notebooks

Add notebook dependencies to the same runtime environment when needed:

```sh
uv sync --locked --group notebooks
uv run --group notebooks python -m ipykernel install --user --name smart-parking-system --display-name "Python 3.12 - Smart Parking"
```

Select that kernel in VS Code/Jupyter. Notebooks 01–06 cover the baseline,
detector training, OCR comparison, labeling, recognizer fine-tuning, and end-to-end
evaluation. Notebook 07 uses the isolated YOLO environment. Notebook 08 labels
camera polygons without modifying source images.

Download the Indonesian plate dataset only when needed:

```sh
uv run --group notebooks python -c "from pathlib import Path; import kagglehub; target=Path('data/raw/indonesian-plate-number'); target.mkdir(parents=True, exist_ok=True); print(kagglehub.dataset_download('imamdigmi/indonesian-plate-number', output_dir=str(target)))"
```

YOLO training remains isolated in `.venv_yolo` to avoid changing the runtime
PaddleOCR environment. On Windows PowerShell:

```powershell
uv venv --python 3.12 .venv_yolo
uv pip install --python .venv_yolo/Scripts/python.exe ultralytics PyYAML
uv pip install --python .venv_yolo/Scripts/python.exe "torch==2.14.1+cu126" "torchvision==0.29.1+cu126" --index-url https://download.pytorch.org/whl/cu126
.venv_yolo/Scripts/python.exe ml/training/train_parking_plate_detector.py
```

The CUDA pins above preserve the existing Windows training instructions; verify
their availability and driver compatibility for your machine. On macOS/Linux,
use `.venv_yolo/bin/python` and install a platform-compatible Torch build instead.
These GPU-specific dependencies are deliberately outside the runtime lockfile.
The parking dataset is expected at `TEMPORARY/Test V2/`; the baseline detector is
expected under `ml/experiments/yolo_license_plate_detector/yolo11n_plate_v1/`.

Subsequent segmentation and camera-adaptation workflow:

```powershell
.venv_yolo/Scripts/python.exe ml/training/build_plate_segmentation_dataset.py
.venv_yolo/Scripts/python.exe ml/training/train_plate_segmentation.py
uv run python ml/training/build_camera_adaptation_dataset.py
.venv_yolo/Scripts/python.exe ml/training/train_camera_adapted_segmenter.py
.venv_yolo/Scripts/python.exe ml/training/compare_plate_segmenters.py
uv run python ml/training/evaluate_camera_anpr.py
```

OCR perspective augmentation and comparison:

```sh
uv run python ml/training/build_perspective_ocr_dataset.py
uv run python ml/training/paddleocr_runner.py TEMPORARY/PaddleOCR/tools/train.py -c ml/experiments/paddleocr_plate_recognizer/plate_recognizer_perspective_v3.yml
uv run python ml/training/evaluate_plate_recognizers.py
```

The script defaults still expect previously generated datasets/configurations and
checkpoints. They do not recreate missing training history automatically. Camera
split grouping keeps capture bursts together; held-out data must remain separate
from model tuning. Evaluate accuracy on multiple vehicles and conditions: the
current camera-ANPR evaluation script has one fixed plate as its ground truth.

## What verification establishes

See [the product requirements](docs/product/PRD.md) for implemented workflows and
future capabilities, and [the verification record](docs/engineering/VERIFICATION.md)
for completed migration checks and remaining limits. Automated tests can prove mocked flows, validation, geometry,
and resource cleanup. Real accuracy, camera calibration, serial reliability, GPU
training, and physical barrier safety require separate evidence and hardware.

Datasets, captures, model weights, training outputs, environments, and secrets stay
out of Git. Commit source, configuration, lockfiles, generated API types, and
notebooks without execution output.
