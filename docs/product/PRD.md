# Product Requirements — Smart Parking System

Version 3.0 · December 22, 2026 · Parking operations and software MVP

**Status** — Decisions D-01 through D-95 and the six-state visit lifecycle
define the target. Visit persistence and transition validation are implemented. See the
[architecture specification](../architecture/ARCHITECTURE.md) for the proposed
design and the [verification record](../engineering/VERIFICATION.md) for earlier checks.

## Purpose and users

Operators need to admit a vehicle once, collect the correct amount once and
know whether it has left. Admins manage staff, rates, benefits and exceptions.
Developers and operators can continue using Inspection for diagnostics.

**Current boundary.** Parking operations saves Entry and Exit identification
attempts, authorizes pending entries and matches exit plates to open visits.
Staff can review the visit queue, exceptions and parking history, freeze
checkout totals and cancel verified unpaid checkouts.
Development supports simulated entry, exit barrier outcomes and verified departure.
Inspection and uploads remain diagnostic.
`ACCEPT` means the text passes syntax and confidence checks. Neither recognition
nor registration grants access. Parking settlement records full cash or an
automatic zero balance separately from membership payments. Staff can reconcile
cash already received after a reload or handover. Physical passage sensing
and barrier control are pending.

**Target.** Automate routine entry and exit for members and regular visitors.
The software MVP keeps an operator for capture, simulated passage, cash and
exceptions. It serves one tenant without a capacity limit. Motorcycles and cars
use the same flow, default rate and shared membership configuration.

## Delivery scope

| Stage | Outcome | Boundary |
| --- | --- | --- |
| Software MVP (D-01–08, D-27–34) | One webcam, explicit Entry/Exit modes, simulated barrier and passage, durable visits, checkout, evidence, recovery and history | No physical actuation. Keep diagnostic uploads isolated from transactions. |
| Physical pilot (D-31–35) | One dedicated lane per direction with its own camera, approach and passage sensors and barrier | Lane determines direction. Validate movement and independent safety controls before live traffic. |
| Production (D-72–79) | Local operation during Internet outages, secure remote access, encrypted cloud backup and tested recovery | Local service outages require emergency procedures and reconciliation. |
| Later | Integrated QRIS, controlled temporary tickets with photos for unidentifiable vehicles, financial grace periods and additional billing | No automatic penalties, ticket exceptions or additional charges in the MVP. |

Vehicle classification, multiple lanes per direction, continuous video, RTSP,
automated refunds and offline database replication are outside the software MVP.

## Parking operations requirements

### Identification and admission (D-09–26)

1. Bind each attempt to its direction, lane and current vehicle. Protect review
   drafts and evidence from later triggers, late responses and other browsers.
   Stop retrying if the vehicle changes.
2. A single reliable `ACCEPT` may proceed to validation. Retry uncertain, rejected
   or empty reads a bounded number of times on the same vehicle. Conflicting
   reads, multiple plates and exhausted retries require operator verification.
   If a camera or model fails, allow a physically verified manual plate.
3. Record `ANPR`, `CORRECTED` or `MANUAL` as the source. Preserve the original
   result for corrections. Apply identical format, uniqueness and access checks
   to manual input. Hold an unidentified exit for investigation. Deny entry
   when staff cannot verify a plate. Never invent a temporary plate.
4. Admit unknown and registered vehicles on equal terms. A missing default
   rate blocks new entry. Absence of membership means regular pricing. If the
   system cannot establish an eligible member's terms, hold for review.
5. Persist `PENDING_ENTRY` before granting access. Resume repeat requests for
   the same attempt. Enforce one open visit per vehicle and normalized plate.
   Hold conflicts for operator review. Never close an earlier visit automatically.
   Revalidate after any correction.
6. Confirmed entry starts billing and creates or links the stable vehicle in
   the same transaction as the financial snapshot and activation. Confirmed
   cancellation creates no vehicle, fee or payment. If passage is uncertain,
   keep the attempt open and request physical verification.

### Pricing and membership (D-27–30, D-36–40, D-52–57)

- Lock the applicable rate, eligibility and benefit at **confirmed entry**.
  Use the actual passage instant even when recording it later. Apply Jakarta
  calendar dates to membership. A suspended, expired or absent member gets the
  regular rate for a new visit. Suspension alone does not prohibit entry.
- Use the shared benefit effective at entry. Preserve the separate terms on
  the membership purchase receipt. Later enrollment, renewal, suspension,
  expiry, configuration changes and plate corrections leave visit terms intact.
- At confirmed checkout calculate whole rupiah using the existing flat or
  started-block rules. Apply the benefit once to the total. Floor fixed
  discounts at Rp0 and round the percentage payable upward. Freeze the result.
  Measure billable duration from entry to that checkout and actual parking
  duration from entry to departure.

**Example.** At Rp5,000 per started hour, entry at 08:00 and checkout at 09:59
cost Rp10,000 before benefits. Payment at 10:01 and departure at 10:03 leave
the bill unchanged. Billable time is 119 minutes and actual time is 123 minutes.
If the unpaid checkout is cancelled and replaced at 10:03, the original entry
now yields three blocks and Rp15,000 before benefits.

### Exit, payment and recovery (D-41–51, D-58–62, D-87–95)

Use one **parking visit** per authorized attempt. A visit remains open through
`AWAITING_DEPARTURE`. Only `CANCELLED` and `COMPLETED` are terminal.
The [transition contract](../architecture/ARCHITECTURE.md#visit-state-machine)
defines the legal changes.

| Matching state at exit | Required action |
| --- | --- |
| `PENDING_ENTRY` | Verify passage and recover entry from evidence before checkout. |
| `ACTIVE` | Verify identity and confirm checkout using the entry snapshot. |
| `CHECKOUT_PENDING` | Resume the existing checkout. Check payment status before another action. |
| `AWAITING_DEPARTURE` | Verify the settled visit and lane before any retry. Never charge again. |
| Only terminal records or no match | Check for a repeated event, correct the read or recover from evidence. Escalate unresolved cases to an admin. |

Record an automatic `NO_PAYMENT_REQUIRED` settlement for Rp0, including a
fully discounted charge. For positive amounts an operator confirms the full
cash amount received. Keep parking and membership receipts separate. A successful
settlement is immutable. Require durable settlement before normal exit
authorization and confirmed departure before completion.

Cancel only a verified unpaid checkout. Preserve its history and resume the
original visit, counting all elapsed time. Resolve uncertain cash or server
outcomes before accepting a cancellation or another collection. A timeout
prompts review. It cannot establish passage, cancel payment, operate the gate,
restart billing or add a charge. If a paid vehicle returns to the parking area,
hold the exception for review without reopening or rebilling the settled visit.

### Staff controls and evidence (D-63–71, D-80–86)

| Actor | Responsibilities |
| --- | --- |
| Operator and admin | Review active visits, pending checkouts, departures, exceptions and history. Verify plates, take cash, cancel eligible attempts, recover supported entries, confirm observed passage and retry a still-authorized opening. |
| Admin only | Manage pricing, membership settings, registered plate corrections, users and evidence retention. Review unrecoverable cases. Exceptional access and financial actions require a separate policy before they can be enabled. |
| Neither role | Rewrite completed payments, delete transaction history, fabricate entry times or bypass physical safety controls. |

Record the actor or system source, time, reason, affected visit, before/after
state, evidence reference where available and outcome of corrective actions.
Keep routine capture free of unnecessary confirmation steps. Preserve keyboard
access, visible focus, readable lane status and recovery instructions.

Retain the selected entry and exit vehicle images, plate crops, recognition
metadata and relevant exception evidence. Record why evidence is unavailable.
Restrict access to authorized staff with a business need. Discard unused retries.
Admins configure automatic cleanup, default **30 days** after completion or
cancellation. Protect open visits and unresolved cases. Expiring images must
preserve transaction, audit and financial history. Align backup deletion with
the retention policy. Research reuse requires a separate decision.

### Continuity and safety (D-72–79, D-87–95)

Keep local operations available when Internet access fails. If the approach
sensor fails, allow operator capture. If passage sensing fails, require
physical verification. Preserve settlement during a barrier fault. Suspend
automation if local authentication, application or database services fail.
Staff record manual operations under the site emergency procedure and reconcile
them before resuming. Emergency release must work independently of business
authorization and application availability.

## Software MVP acceptance criteria

See the [simulated MVP acceptance report](../engineering/MVP_ACCEPTANCE.md)
for results and remaining hardware checks.

| ID | Scenario | Required outcome |
| --- | --- | --- |
| AC-01 | Unknown vehicle | Commit a new vehicle only on confirmed entry. |
| AC-02 | Registered vehicle | Reuse the stable vehicle ID. |
| AC-03 | Confirmed cancellation | Retain the attempt and reason without a new vehicle or charge. |
| AC-04 | Repeated trigger | Keep one pending attempt and preserve work in review. |
| AC-05 | Different attempt for an occupied identity | Hold for review without changing the existing visit. |
| AC-06 | Verified manual plate | Apply all normal business checks. |
| AC-07 | Unverifiable plate | Deny entry. |
| AC-08 | Multiple plates | Require selection or verified manual input. |
| AC-09 | Regular pricing | Charge flat once or round started blocks up, including exact boundaries. |
| AC-10 | Free member or other zero total | Record one Rp0 settlement automatically. |
| AC-11 | Discounted member | Floor fixed discounts at Rp0 and round percentage payables upward. |
| AC-12 | Membership expires at Jakarta midnight | Respect the confirmed passage instant even in delayed recovery. Preserve the benefit of a pre-midnight entry. |
| AC-13 | Change rates or benefits after entry | Reproduce the original terms at checkout. |
| AC-14 | Cancel unpaid checkout and repeat it later | Retain the old checkout and charge from the original entry. |
| AC-15 | Settlement confirmed | Leave the visit open awaiting departure. |
| AC-16 | Verified departure | Complete the visit once and retain both durations. |
| AC-17 | Re-entry after completion | Allow a new visit. |
| AC-18 | Unmatched exit | Correct the read, recover a supported entry or escalate without inventing a charge. |
| AC-19 | Retention boundary | Expire eligible images and preserve receipts and audit history. |
| AC-20 | Open visit or unresolved dispute | Protect evidence even after the configured period. |

| ID | Failure or race | Required outcome |
| --- | --- | --- |
| RC-01 | Concurrent entry requests | At most one open visit per normalized plate and linked vehicle. |
| RC-02 | Concurrent checkout requests | One current checkout with a single frozen total. |
| RC-03 | Cash double-click or two terminals | One collection attempt at a time and one settlement. |
| RC-04 | Payment response lost | Resolve the original reference without asking for cash again. |
| RC-05 | Restart with open visits | Restore committed state and outstanding reviews without replaying old gate commands. |
| RC-06 | Sensor counter reset | Do not fabricate a capture or transaction. |
| RC-07 | Recognition unavailable | Complete a verified manual attempt. |
| RC-08 | Barrier failure after payment | Retain settlement and verify position before an authorized retry. |
| RC-09 | Departure timeout | Request physical review without automatic completion or additional billing. |
| RC-10 | Staff session expires | Clear private UI data. Retain committed visits and unresolved collections. |
| RC-11 | Image storage unavailable | Expose missing evidence and its reason to authorized reviewers. |
| RC-12 | Activation fails after passage | Recover from evidence with the original time and terms or escalate. |
| RC-13 | Duplicate passage event | Apply the transition once. |
| RC-14 | Internet disconnected, local stack healthy | Continue local authentication, recognition and cash processing. |
| RC-15 | Paid visit detected again | Verify the existing settlement without a second charge. |

Also verify that uploads, late responses, a second browser and direction changes
cannot create an unauthorized visit or overwrite a review. Deny invalid transitions
and role violations on the server. Test cancellation racing settlement, a stale
receipt request after re-checkout and concurrent retention cleanup during review.

Physical pilot and production criteria are separate
[release gates](../architecture/ARCHITECTURE.md#release-gates).

## Current implementation

| Area | Implemented behavior |
| --- | --- |
| Web | React and TypeScript inspection workspace with TanStack Router and Query, Tailwind v4, and shadcn |
| API | Authenticated FastAPI image analysis, detailed health, sensor status, development-only simulation; public liveness |
| Accounts | PostgreSQL accounts, opaque cookie sessions, Argon2 passwords, CSRF/origin checks, persistent throttling |
| Administration | Admin/operator roles, manual one-time invitations and reset links, activation and role changes, last-admin protection |
| Vehicle records | Staff registration, optional regular-visitor customer names, normalized unique plates, search/pagination, versioned edits, admin-only plate corrections with reasons, retained change history |
| Parking visits | Internal six-state lifecycle, durable event history, replay protection, open plate and vehicle uniqueness, authenticated lookup by visit ID |
| Operator queue | Staff can filter open visits, exceptions and history while keeping the current lane review. Confirmed occupancy excludes pending entries. Rows show identity sources, frozen amounts, settlement and the next verification step. |
| Exception review | Duplicate entry and unmatched exit reads persist across restarts. Staff can check saved evidence, correct a read, recover a recorded entry outcome, confirm non-entry or escalate. Only admins can clear holds. A missing passage time or missing entry terms require investigation. |
| Parking pricing | Admin-managed flat/duration rules, arbitrary positive minute/hour blocks, one explicitly selected default, retained terms/history, exact started-block calculation and frozen checkout totals using entry terms |
| Membership configuration | One admin-managed fee, dynamic fixed-day period and shared Free/fixed/percentage benefit; version history and conflict protection |
| Membership operations | Staff enrollment/renewal, full cash or zero-fee settlement, inclusive Jakarta validity, eligibility lookup, immutable payment terms/history, admin suspension/resume and status audit. Confirmed entry freezes eligibility and the applicable benefit at passage. |
| Vision | Reusable `parking_vision` package: YOLO detection/segmentation, perspective correction, preprocessing variants, PaddleOCR, recognition ranking |
| Camera | Shared webcam preview and plate review, diagnostic Inspection and uploads, explicit Entry/Exit modes, stale-request cancellation, track cleanup and permission/error feedback |
| Parking operations | Protected per-vehicle review, two same-vehicle retries, verified manual fallback, original reads and final source retained, denial or hold for unverifiable plates. Entry checks reserve one pending visit and suppress repeat opening permissions. Development supports simulated entry, reversal and timeout with durable evidence. Exit review checks identity, entry evidence and current visit state before directing staff to checkout, settlement verification or recovery. |
| Parking settlement | Exclusive cash collection, durable cash reports, audited handover with the original payment reference, automatic Rp0 settlement and immutable parking receipts. Only the initial settlement can authorize exit. |
| Simulated departure | In development, a barrier fault or timeout keeps the settled visit open for review. Retry requires verification of the same vehicle and receipt. Verified passage completes the visit once and preserves billable and actual durations separately. |
| Vehicle trigger | Arduino Nano + HC-SR04 firmware, USB serial reader, armed-browser capture |
| Model lifecycle | Lazy, serialized model initialization and serialized inference off the API event loop |
| Workspace | npm workspaces/Turborepo application tasks and uv-managed Python 3.12 dependencies |
| Research | Eight notebooks; reusable dataset preparation, training, evaluation, and packaging scripts |
| Verification | Python and frontend unit tests, mocked browser tests; real model/hardware checks require local artifacts |

The independent webcam Python entrypoint was a placeholder and has been removed.
The browser is the implemented camera interface. The preserved camera YAML is
research configuration; it is not consumed by the web application's camera flow.

## Existing workflows and invariants to preserve

1. Upload JPEG, PNG, WEBP, or BMP files with a 12 MB limit. Reject empty,
   unsupported, oversized, or undecodable input. Do not retain Inspection
   uploads as visit evidence. Multipart handling may use temporary storage.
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
    reject stale or competing writes. Keep enrollment terms on receipts and
    save independent visit terms at confirmed entry.
14. Enrollment requires a name and plate and creates/reuses the vehicle atomically
    with settlement. Record only the full configured cash fee, or a no-payment
    settlement for zero. Payment day is day one; active renewals extend expiry and
    expired renewals start on payment day. Expiry ends at midnight in Jakarta.
    Suspensions do not pause or clear on renewal, and resume never extends expiry.
    Retain payment-time fee/duration/benefit/identity and actor/time. Reject stale
    price, vehicle, membership or day confirmations. Stable request references and
    transactions prevent repeated/concurrent payments; completed receipts have no
    edit/delete API. An uncertain browser attempt survives refresh within the same
    tab/session and is cleared on sign-out; after session loss, staff review history
    before another transaction. Status changes are admin-only, with optional reason.

## Existing acceptance and evidence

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
  session loss and late-response cleanup. Configuration tests remain separate
  from the membership-operation verification below.
- Membership-operation tests cover inclusive Jakarta boundaries, active/expired
  renewals, suspension/resume, regular-price fallback, immutable purchased terms,
  idempotent receipts, concurrent enrollments/renewals, transaction rollback,
  permissions, stale confirmations and migration integrity. Browser tests cover
  cash/zero-fee enrollment, renewals, admin/operator controls, history, lost-response
  recovery after reload, sign-out cleanup, search, filtering and pagination.
- Capture-mode tests cover explicit direction, keyboard selection, plate correction
  and normalization, manual fallback after recognition errors or empty results,
  ambiguous detections, cancelled encoding/requests, retained original evidence,
  sensor disarming and cleanup on source/navigation/session changes. These verify
  capture preparation only, without parking-record writes or Arduino.

These checks do not establish real recognition accuracy, camera calibration,
end-to-end hardware reliability, or suitability for automatic barrier operation.
No model-quality or latency results are claimed without representative data.

## Revision notes

Version 3.0 extends the v2.6 webcam baseline. The previous demo scope described
staff-reviewed checkout generally. The revised policy makes zero-amount
settlement automatic and reserves cash confirmation for positive amounts.
Keep delivery incremental, with one verified task at a time for user review.
Earlier PRD and Demo Flows in Daedron may describe the previous scope.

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
