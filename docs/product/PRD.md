# Product Requirements — Smart Parking System

Version 2.1 · November 19, 2026 · Invitation-only inspection workspace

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

These checks do not establish real recognition accuracy, camera calibration,
end-to-end hardware reliability, or suitability for automatic barrier operation.
No model-quality or latency results are claimed without representative data.

## Deferred capabilities

Vehicle registration and authorization, durable parking sessions, storage of
recognition history, IP-camera/RTSP ingestion, barrier commands and safety interlocks,
and production deployment remain future work. The barrier-controller sketch is
still a placeholder. Never label them implemented based on repository scaffolding.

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
