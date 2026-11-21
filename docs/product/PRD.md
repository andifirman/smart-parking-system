# Product Requirements — Smart Parking System

Version 2.4 · November 21, 2026 · Shared membership configuration

## Purpose and users

Smart Parking helps developers and parking operators inspect Indonesian vehicle
plates from uploaded images or a local webcam. Its implemented capability is
plate detection and recognition, with an optional Arduino vehicle-presence trigger.

The longer-term goal is parking access control. Recognition confidence is not
vehicle authorization: `ACCEPT` means recognized text meets a syntax and OCR
confidence threshold, not that a vehicle is permitted to enter.

## Current implementation

| Area | Implemented behavior |
| --- | --- |
| Web | React and TypeScript inspection workspace with TanStack Router and Query, Tailwind v4, and shadcn |
| API | Authenticated FastAPI image analysis, detailed health, sensor status, development-only simulation; public liveness |
| Accounts | PostgreSQL accounts, opaque cookie sessions, Argon2 passwords, CSRF/origin checks, persistent throttling |
| Administration | Admin/operator roles, manual one-time invitations and reset links, activation and role changes, last-admin protection |
| Vehicle records | Staff registration, optional regular-visitor customer names, normalized unique plates, search/pagination, versioned edits, admin-only plate corrections with reasons, retained change history |
| Parking pricing | Admin-managed flat/duration rules, arbitrary positive minute/hour blocks, one explicitly selected default, retained terms/history, exact started-block calculation; visit billing integration remains pending |
| Membership configuration | One admin-managed fee, dynamic fixed-day period and shared Free/fixed/percentage benefit; version history and conflict protection; enrollment, renewal, eligibility and payment integration remain pending |
| Vision | Reusable `parking_vision` package: YOLO detection/segmentation, perspective correction, preprocessing variants, PaddleOCR, recognition ranking |
| Camera | Browser webcam preview, manual frame capture, track cleanup, permission/error feedback |
| Vehicle trigger | Arduino Nano + HC-SR04 firmware, USB serial reader, armed-browser capture |
| Model lifecycle | Lazy, serialized model initialization and serialized inference off the API event loop |
| Workspace | npm workspaces/Turborepo application tasks and uv-managed Python 3.12 dependencies |
| Research | Eight notebooks; reusable dataset preparation, training, evaluation, and packaging scripts |
| Verification | Python and frontend unit tests, mocked browser tests; real model/hardware checks require local artifacts |

The independent webcam Python entrypoint was a placeholder and has been removed.
The browser is the implemented camera interface. The preserved camera YAML is
research configuration; it is not consumed by the web application's camera flow.

## Required workflows and invariants

1. Upload JPEG, PNG, WEBP, or BMP files with a 12 MB limit. Reject empty,
   unsupported, oversized, or undecodable input. Keep uploads in memory.
2. Return annotated image evidence, plate crops and strings, recognition decisions,
   detection/OCR confidence, geometry, preprocessing variant, and latency.
3. Load packaged detector/recognizer assets once; report missing assets honestly.
   Model paths, ranking algorithms, and thresholds remain compatible.
4. Start webcam capture only with browser permission. Stop tracks on close,
   navigation, unmount, or initialization failure.
5. Poll sensor state every 500 ms. Establish a fresh baseline on arm, handle new
   event IDs once, and reset the baseline when the backend's counter decreases.
   Consume events while recognition is busy without queuing another capture.
6. Require development mode for simulation. Firmware detection remains stable
   presence within 35 cm and clearance at 50 cm; preserve hardware calibration.
7. Keep API requests responsive during recognition. Never initialize duplicate
   model instances from concurrent first requests.
8. Provide keyboard access, visible focus, responsive layouts, and clear loading,
   empty, disconnected, permission-denied, and error states.

9. Require invitation-only accounts for inspection and API access. Only admins
   manage accounts and invitation/reset links. Revoke sessions on security-relevant
   account changes and preserve at least one active admin.
10. Release camera tracks, stop polling, and clear private evidence on session loss.
    Raw session, invitation, and reset tokens are never stored in PostgreSQL.
11. Keep a stable vehicle ID when correcting plates. Both roles may register and
    edit customer names; only admins may change plates, with a required reason.
    Record actor, time, and before/after values atomically with each change.
    Reject duplicate normalized plates and stale edits; expose no deletion action.
    Regular visitors may have a plate-only record. Registration is not membership
    or authorization and does not start billing.
12. Admins manage pricing independently of vehicles. Maintain one selected
    default for all vehicles and report missing configuration explicitly. Flat
    rates charge once per visit. Duration rates charge every started block,
    minimum one, with exact boundaries: six hours is one six-hour block and any
    additional time starts the next. Accept whole, nonnegative rupiah and positive
    whole minute/hour durations. Retain previous terms, actor and time; reject
    stale edits and concurrent default replacement. Pricing has no deletion action.
13. Keep exactly one shared membership configuration, with no packages or
    per-vehicle overrides. Store a whole, nonnegative rupiah fee, positive whole
    days, and one benefit: Free, fixed whole-rupiah discount or integer 0–100
    percentage discount. Apply benefits once to the regular visit total, floor
    fixed-discount payables at zero, and round percentage payables upward to whole
    rupiah using integer arithmetic. Retain previous configurations and actors;
    reject stale or competing writes. Later enrollment and visit workflows must
    save the applicable terms without rewriting paid or historical records.

## Acceptance and evidence

- Existing recognition, geometry, dataset-helper, and sensor tests continue to pass.
- API tests use fake models to verify validation, wire contracts, errors, simulation,
  model initialization, and concurrent sensor requests.
- Frontend tests cover camera lifecycle, arming, stale/duplicate events, counter
  resets, overlapping submissions, and error recovery.
- Mocked browser tests cover uploads, evidence, webcam capture, keyboard operation,
  and desktop/mobile layouts. FastAPI serves the production build at `/`.
- Type generation checks detect differences between OpenAPI and frontend types.
- PostgreSQL integration tests cover sessions, CSRF/origin enforcement, throttling,
  invitations/resets, revocation, and concurrent account transitions.
- Browser tests cover sign-in, account management, role restrictions, token-link
  handling, and camera cleanup after account navigation or session expiry.
- Vehicle tests cover registration, normalization, validation, duplicate and stale
  writes, concurrent registration/edits, permissions, retained history, and
  reversible additive migrations. Browser tests cover registration/search,
  corrections/history, errors, session loss, keyboard operation and three widths.
- Pricing tests cover flat/arbitrary-duration calculations, zero/minimum/exact
  boundary cases, invalid terms, role/CSRF/origin enforcement, concurrent default
  selection/edits, retained terms, pagination, and additive reversible migrations.
  Browser coverage includes forms, defaults, errors/conflicts, history, operator
  restrictions, session loss, keyboard controls and narrow-screen overflow.
- Membership-configuration checks cover fee/day/benefit validation, the singleton
  constraint, concurrent creation/updates, permissions, retained terms, fixed
  discount floors and exact upward percentage rounding. Browser checks cover all
  benefit choices, keyboard tabs/forms, conflicts/errors, history pagination,
  session loss and late-response cleanup. These do not test member enrollment,
  renewal, eligibility or payment workflows.

These checks do not establish real recognition accuracy, camera calibration,
end-to-end hardware reliability, or suitability for automatic barrier operation.
No model-quality or latency results are claimed without representative data.

## Deferred capabilities

Vehicle authorization, durable parking visits, billing integration, membership enrollment/renewal, cash payments,
storage of recognition history, IP-camera/RTSP ingestion, barrier commands and safety
interlocks, and production deployment remain future work. The barrier-controller sketch is
still a placeholder. Never label them implemented based on repository scaffolding.

The approved next scope is a single-tenant, unrestricted-capacity webcam demo:
shared membership enrollment/renewal, eligibility and full cash payments;
automatic eligible entries; staff-reviewed exceptions and checkout; and separate
departure confirmation. Rates and benefits will be snapshotted at entry, checkout
will freeze billing, and completed financial records will be immutable. One
built-in webcam with manual Entry/Exit capture precedes separate cameras/Arduinos.
Vehicle records, parking-pricing and shared membership configuration are implemented. The remaining
demo features are approved but **not implemented**. Work is delivered one task
at a time, stopping for user review after each verified task. Daedron's approved
PRD and Demo Flows hold the detailed approved decisions and delivery status.

## Operational constraints and open decisions

- Package and distribute detector/recognizer artifacts separately from source.
- Keep datasets, captures, model weights, secrets, and generated training runs out
  of Git. Research GPU environments remain separate from runtime dependencies.
- Local default is loopback access. Remote camera use needs HTTPS and a separate
  deployment/security design before exposing the service.
- Accuracy targets, representative evaluation data, real camera placement, retention
  policy for manually collected research data, and barrier safety remain undecided.

The original detailed Phase 1 requirements are retained as a
[historical snapshot](archive/PRD-2026-10-30.md).
