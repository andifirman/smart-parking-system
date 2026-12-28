# Smart Parking System architecture specification

December 22, 2026 · Target design for [PRD v3.0](../product/PRD.md)

**Design decision.** Keep the React client, FastAPI modular monolith, local
ANPR package and one PostgreSQL database. Give a parking service in FastAPI
ownership of visits. A single transaction can then protect visit state, vehicle
identity, prices and receipts. Keep camera acquisition, inference, file I/O
and physical movement outside that transaction.

The [current camera workflow](../product/PRD.md#current-implementation) saves
identification attempts, authorizes pending entry and supports simulated
entry outcomes in Parking operations. Inspection stays local to the
diagnostic workflow. The [visit service](../../apps/api/app/services/visit_service.py)
implements the transition graph, persistence, concurrency and replay checks.
Operational handlers must verify the business preconditions below and commit
their effects in the same transaction. Parking checkout reserves cash collection
and commits the receipt with the settlement event. Development supports
simulated departure. Physical passage sensing remains planned.

## System boundary

```mermaid
flowchart TB
    Remote[Remote admin] -.-> Gateway[Secure access gateway]
    subgraph Site[Local parking site]
        Staff[Operator console] --> Web[Local HTTPS endpoint]
        Web --> API[FastAPI and staff authorization]
        API --> Vision[Local ANPR]
        API --> Parking[Parking service]
        Parking --> Terms[Vehicle, pricing and membership services]
        Parking --> DB[(PostgreSQL)]
        Terms --> DB
        Parking --> Evidence[Evidence management]
        Evidence --> Files[(Private image storage)]
        Evidence --> DB
        Parking <-->|Commands and observations| Lanes[Lane simulator or device integration]
        Lanes -.-> Controller[Physical controller with safety interlocks]
        Controller -.-> Lanes
    end
    Gateway -.-> Web
    DB -.-> Backup[Encrypted off-site backup]
    Files -.-> Backup
```

For the MVP the browser takes the frame from one webcam, attaches the selected
direction to an operational attempt and submits the image to the local API.
An operator simulates barrier responses and passage outcomes. Use the same
business checks for simulated and physical passage. Isolate simulation from
live devices and disable it in live operation. Remote browsers cannot acquire
a lane camera through the existing local webcam feature.

| Responsibility | Existing foundation and required change |
| --- | --- |
| Operator UI | Reuse [capture and review](../../apps/web/src/pages/inspection.tsx). Keep Inspection and uploads diagnostic. Show the current attempt, lane, action, result and unresolved exceptions in Operations. Rehydrate visits from the server after login or refresh. |
| Recognition | [ANPR](../../packages/vision/src/parking_vision/recognition/anpr_service.py) returns text, decisions, timing and evidence. Keep recognition separate from authorization. Bind automatic decisions to the server's result for that frame. |
| Business decisions | The proposed parking service verifies the staff or device identity, lane, attempt, visit, eligibility and command preconditions. Derive monetary values and state on the server. |
| Identity and terms | Reuse [vehicle registration](../../apps/api/app/services/vehicle_service.py), [membership](../../apps/api/app/services/membership_service.py), [pricing](../../apps/api/app/services/pricing_service.py) and [benefit arithmetic](../../apps/api/app/services/membership_config_service.py). |
| Persistence | PostgreSQL owns current state, snapshots, receipts and audit records. Private storage holds selected images. A missing image and a missing financial transaction require different recovery. |
| Lane and controller | A lane observes physical movement. The controller decides whether an authorized motion is safe. Only a verified passage or an audited physical check changes occupancy. |

## Visit state machine

One visit starts with an authorized attempt. It can exist before a permanent
vehicle record. `PENDING_ENTRY` reserves the plate. It remains open without
counting the vehicle as inside. The other open states (`ACTIVE`, `CHECKOUT_PENDING`
and `AWAITING_DEPARTURE`) count as confirmed inside for normal occupancy reports.
Report unresolved passage separately so staff can see uncertainty.

`GET /api/visits` returns a page of staff-only summaries and site-wide
occupancy counts in one PostgreSQL statement. It joins the current event,
the non-cancelled checkout and its receipt. The exceptions view also includes
unresolved plate attempts without assigning them to a visit. The queue omits
payment references, evidence payloads and opening permissions.

Operations refreshes this query independently of the lane review. Session
cleanup cancels outstanding reads and removes the private cache. Reloading
restores committed records without resuming an old command.

```mermaid
stateDiagram-v2
    [*] --> PENDING_ENTRY: Authorize entry
    PENDING_ENTRY --> ACTIVE: Confirm passage
    PENDING_ENTRY --> CANCELLED: Confirm cancellation
    ACTIVE --> CHECKOUT_PENDING: Confirm checkout
    CHECKOUT_PENDING --> ACTIVE: Cancel verified unpaid checkout
    CHECKOUT_PENDING --> AWAITING_DEPARTURE: Settle cash or Rp0
    AWAITING_DEPARTURE --> COMPLETED: Confirm departure
    COMPLETED --> [*]
    CANCELLED --> [*]
```

### Command contract

Authenticate and authorize each command. Resolve any recorded replay before
checking the expected state and version for a new change. Correlate requests
with an attempt or visit and a stable operation reference. Persist the
transition, actor, occurrence time, recorded time and relevant evidence or reason
together with its business effects. Return the committed state and references.
Reject every other transition. A replay of a successful command returns its
recorded result without repeating side effects.

| Command | From | To | Guard and atomic effects |
| --- | --- | --- | --- |
| Authorize entry | New attempt | `PENDING_ENTRY` | Verify normalized plate, readiness and absence of a conflicting open visit. Bind lane and attempt. Commit before issuing an opening authorization. |
| Confirm entry | `PENDING_ENTRY` | `ACTIVE` | Require verified passage. Link or register vehicle, set actual entry instant, save effective terms and start billing together. |
| Cancel entry | `PENDING_ENTRY` | `CANCELLED` | Require verified cancellation and invalidate unused authorization. Retain the reason. Do not create a vehicle or charge. |
| Confirm checkout | `ACTIVE` | `CHECKOUT_PENDING` | Verify exit identity. Freeze the checkout instant, duration, regular amount, discount and payable amount in a new checkout. |
| Cancel checkout | `CHECKOUT_PENDING` | `ACTIVE` | Require a definitively unpaid checkout with no unresolved cash or payment attempt. Close that checkout as cancelled. Keep original entry time and terms. |
| Settle checkout | `CHECKOUT_PENDING` | `AWAITING_DEPARTURE` | Bind the current checkout. Confirm full cash or automatically record `NO_PAYMENT_REQUIRED` for zero. Commit immutable settlement with the transition. |
| Confirm departure | `AWAITING_DEPARTURE` | `COMPLETED` | Require verified departure for this visit. Record the departure instant, finish occupancy and invalidate authorization. |

An automatic Rp0 checkout can commit both logical transitions in one database
transaction with both events recorded. Staff need no intermediate confirmation.
Recognition status, device faults, operator review and uncertain payment
outcomes are independent facts. A barrier fault after settlement therefore
leaves the visit in `AWAITING_DEPARTURE`.

## Entry flow

```mermaid
flowchart TD
    Start[Start lane attempt] --> Read[Identify one vehicle]
    Read --> Quality{Recognition outcome}
    Quality -->|Reliable single read| Validate[Validate identity and terms]
    Quality -->|Uncertain or empty| Retry{Same vehicle and retry left?}
    Retry -->|Yes| Read
    Retry -->|No| Review[Operator verifies identity]
    Quality -->|Conflicting or multiple| Review
    Review -->|Verified| Validate
    Review -->|Unverifiable| Deny[Deny entry]
    Validate -->|Replay| Resume[Resume current state]
    Validate -->|Conflict or missing terms| Hold[Hold for review]
    Validate -->|Eligible| Save[Commit PENDING_ENTRY]
    Save --> Open[Authorize this lane]
    Open --> Outcome{Passage outcome}
    Outcome -->|Confirmed| Activate[Commit activation and snapshot]
    Outcome -->|Cancelled| Cancel[Commit CANCELLED]
    Outcome -->|Unknown or timeout| Check[Verify physical condition]
    Check -->|Observed outcome| Outcome
    Check -->|Unresolved| Hold
```

- [Parking operations](../../apps/web/src/pages/operations.tsx) reserves an
  attempt ID before encoding. The capture and review endpoints under
  `/api/operations/{attempt_id}` bind the actor, direction and expected frame
  count. [Server decisions](../../apps/api/app/services/operations.py) use
  recognition results from up to three frames. Only metadata is retained.
  A busy lane retains its
  current review. Record or signal another arrival separately. Never replay a
  late frame as a fresh arrival. A new attempt cannot inherit an old result.
- On camera or model failure offer manual identification. An operator may
  correct the read without editing the registered vehicle. Revalidate the
  normalized plate and any membership match after correction.
- `POST /api/operations/{attempt_id}/entry` accepts a request ID, direction,
  lane and expected plate. The server checks the authenticated operator's
  saved read or verification under the same lock as corrections. It commits
  the visit and event before returning `opening_authorized: true`. Replays
  return the original pending state and pricing category with
  `opening_authorized: false`, even after later transitions. Read the current
  visit before acting on a previously recorded result.
- In development, `POST /api/visits/{visit_id}/simulate-entry` binds a request
  ID, expected visit version and outcome to the original staff account.
  The [entry service](../../apps/api/app/services/entry_service.py) records
  timeout separately from the single definitive outcome. For a crossing, one
  PostgreSQL statement reads the server time and effective terms. Evidence
  commits first so a failed activation can reuse the same time and terms.
  Activation commits the vehicle link, billing snapshot and event together.
  A pending visit exposes unresolved evidence as `entry_review` on read.
- A conflicting visit remains open. Resolve a mistaken read, recover a missed
  departure from evidence or hold for admin review. Repeat validation after
  resolution. Returning a pending record does not authorize another opening.
- Verify default rate availability before entry. At passage, resolve the rate
  and shared benefit effective at that instant. Record the stable vehicle ID
  and historical plate independently so later corrections preserve history.

### Time and financial terms

Store instants in UTC and evaluate membership dates in `Asia/Jakarta`. Capture
the occurrence time and its source independently from server receipt and commit
times. Reject impossible ordering. Use server-controlled time for checkout.
For hardware, validate clock skew and the event source before trusting a
device time. An operator correction needs supporting evidence and an audit trail.

For example, authorization at 23:59:55 followed by passage at 00:00:03 uses
the new Jakarta day, even if activation is retried later. Today's membership
lookup alone cannot establish historical eligibility. Resolve the effective
default selection, rate version, member validity and suspension history,
configuration version and plate association at passage. Preserve those terms
or the facts required to reconstruct them when processing is delayed. If
history or passage timing is ambiguous, keep a recovery case open. Never
substitute today's price or silently remove an uncertain benefit.

## Exit flow

`POST /api/operations/{attempt_id}/exit` uses the same actor, direction, lane,
plate and review checks as admission. The [lookup](../../apps/api/app/services/operations.py)
compares the entry plate and current registration across open visits. A
conflict or an exit read predating entry cannot advance checkout. The response
includes available entry evidence and the next review step. For checkout or
settlement it checks the event at the current visit version. A match is
read-only. Any subsequent financial or gate action must revalidate the visit
and its version in its own transaction.

```mermaid
flowchart TD
    Capture[Verify exit plate] --> Lookup{Open visit}
    Lookup -->|Missing or pending entry| Recover[Recover or escalate]
    Recover -->|Verified| Lookup
    Lookup -->|Active| Checkout[Freeze checkout]
    Lookup -->|Checkout pending| Resume[Check prior payment]
    Checkout --> Due{Amount due}
    Resume -->|Unpaid| Due
    Resume -->|Uncertain| Reconcile[Reconcile before retry]
    Reconcile -->|Resolved| Lookup
    Due -->|Rp0| Commit[Commit settlement]
    Due -->|Positive| Cash[Confirm full cash]
    Cash -->|Received| Commit
    Due -->|Cancel while unpaid| Active[Resume ACTIVE]
    Commit --> Verify[Check paid visit and lane]
    Lookup -->|Awaiting departure| Verify
    Verify -->|Authorized| Gate[Open and monitor]
    Gate -->|Passage verified| Complete[Commit COMPLETED]
    Gate -->|Fault or timeout| Inspect[Verify physically]
    Inspect -->|Already departed| Complete
    Inspect -->|Safe retry needed| Verify
```

A missed entry requires a verified identity, actual passage time and applicable
terms. Staff may recover from supported records with provenance, using the same
uniqueness and financial checks. A fully missing attempt requires an audited
reconstruction of the original events, with no live opening command. If proof
is insufficient, escalate. Never infer a right to take a vehicle from payment
alone. Do not charge a missing-entry penalty.

Hold unresolved cases for staff review. A checkout timeout leaves the quote
frozen pending review. A fault after settlement cannot revoke the receipt.
Before allowing another opening, check that the original vehicle is still
waiting to leave. Escalate mismatched identities and unverified departures.

`POST /api/operations/{attempt_id}/checkout` locks the visit and registration,
rechecks the exit match and records a checkout keyed by its confirmation event.
A partial unique index permits only one non-cancelled checkout per visit.
`POST /api/operations/{attempt_id}/checkout/cancel` binds the current checkout
ID and visit version, verifies unpaid status and requires a reason and explicit
staff confirmation. Its cancellation event preserves the actor and time.
Retries return the original result. The client reads the current exit match
again so a historical response cannot replace a newer bill. Legacy pending
checkouts without a frozen bill require review.

In development, `POST /api/operations/{attempt_id}/simulate-departure` checks
the exit read, locked visit and registration, frozen checkout and original
receipt. Opening, fault and timeout each advance the visit version while
preserving `AWAITING_DEPARTURE`. Staff must verify that the same vehicle is
waiting before retrying or confirm observed passage to complete the visit.
Replaying a request returns the original visit's current state, even after
re-entry. PostgreSQL stores actual elapsed time from entry to departure
separately from the checkout's frozen billable duration.

For the current checkout, calculate the regular amount from the immutable
snapshot and elapsed time. Use `calculate_parking_charge` and apply
`apply_membership_benefit` once if eligible. Preserve the original checkout
on cancellation. A replacement checkout gets a new identity. A late request
for the cancelled checkout cannot settle its replacement.

## Persistence and concurrency

### Logical records

| Record | Data and relationships |
| --- | --- |
| Visit | Attempt reference, lane, state, version, normalized entry plate, vehicle ID required from activation, confirmed entry and departure times, immutable rate and membership snapshot. |
| Checkout | Belongs to one visit. Preserve individual confirmations and cancellations, frozen amount components, time and billable duration. At most one current checkout. |
| Parking settlement | Visit and checkout references, method, amount, actor or system, time, unique request reference and request fingerprint. One completed settlement per MVP visit. Separate from membership receipts. |
| Event and exception history | Operation, source, actor, visit or attempt, previous and next state, timestamps, outcome, reason and resolution. Exceptions such as unmatched exit may precede identification of a visit. |
| Evidence | Attempt or visit, direction, original and final plate, source, recognition decision and confidence, private file references, missing reason, retention and hold status. |

These are logical records. A snapshot may live on the visit. Keep faults with
their own scope, for example an outage affects a lane even if there is no visit.

### Write guarantees

- Enforce uniqueness among open rows in PostgreSQL for the normalized plate
  and, once linked, the stable vehicle ID. Use partial unique indexes over
  the four open states. Guard registered plate changes against conflicting
  open identities. A conflicting registration or plate edit during activation
  requires revalidation, preserving evidence of the actual passage.
- Lock the affected visit or perform a conditional state/version update in a
  short transaction. Enforce a single current checkout and one settlement per
  visit with database constraints. Concurrent cancellation and settlement
  must have one winner. Keep existing actor checks, history and lock ordering
  when reusing vehicle or settings writes. Avoid holding a staff-wide lock
  through a lane operation.
- Follow the existing membership receipt pattern. Persist a unique operation
  reference scoped to its actor or device and bind it to the command, target
  and payload. A repeat returns the prior result after authorization. Reject
  changed payloads or actors and conflicting new requests. A new idempotency
  key cannot override business uniqueness. Read current state before retrying
  any physical effect.
- Reserve a cash collection against the current checkout before prompting
  staff to take money. A second terminal must see the attempt in progress.
  Block cancellation until staff verify that no cash was taken and the attempt
  did not settle. An expired browser session cannot release that guard.
- Treat cash received and a committed receipt as separate facts. A lost
  response or absent receipt alone cannot establish whether cash changed
  hands. Keep an unresolved attempt visible across refresh and staff handover.
  Reconcile the original reference and cash custody before recording or
  cancelling. Never instruct staff to collect the same cash twice.

The checkout stores the first cash report time and the reporting attempt.
A separate commit protects that report from a later receipt failure. The
receipt transaction reacquires the locks and revalidates the exit. A missing
report can also mean the request never arrived, so the reservation stays held.
A fresh exit attempt requires an explicit custody check and reason before
settlement. The server resolves the existing reference, audits the reviewing
actor and suppresses opening permission on reconciliation.

The authenticated cash review endpoint returns status only. The browser can
retain a session-scoped checkout ID to check an interrupted response. The
marker carries no payment command, plate, cash amount or evidence. Session
cleanup removes it. A new operator verifies the plate before viewing details.

```mermaid
sequenceDiagram
    participant UI as Operator
    participant API as Parking service
    participant DB as PostgreSQL
    participant Gate as Lane
    UI->>API: Confirm cash for checkout with reference R
    API->>DB: Verify reservation and commit cash report
    API->>DB: Recheck visit and commit receipt, transition and audit
    DB-->>API: Committed
    API--xUI: Response lost
    UI->>API: Resolve R for the same checkout
    API->>DB: Read receipt and current visit
    DB-->>API: Existing settlement and latest state
    API-->>UI: Show paid without collecting again
    opt Same vehicle and verified need to open
        API->>Gate: Issue valid authorization after lane checks
    end
```

### Evidence lifecycle

Keep selected images in private local storage with opaque references and
authenticated, visit-scoped reads. Never serve the image directory as public
static content. Protect previews and clear private client data on session
loss. Store the original recognition alongside the correction. Retain only
the evidence selected for a completed action or an investigation.

File operations and database commits can fail independently. Stage files under
unique references, track missing or incomplete writes, and reconcile unreferenced
files. Record capture or storage failure without erasing passage or payment facts.
Alert staff on storage pressure and require review when evidence is insufficient.

The API runs retention at startup and hourly. The latest admin policy version
defaults to 30 days when no changes exist. Calculate elapsed days from the
terminal visit event or, for standalone cases, the audited correction, recheck,
dismissal or denial. Keep the latest applicable anchor across shared captures.
Unresolved cases and open visits block expiry. Lane decisions, holds and policy
updates share a PostgreSQL advisory lock. Cleanup takes its exclusive form and
rechecks eligibility, then commits `expired_at` before unlinking files.
A failed unlink remains eligible for retry until `deleted_at` is recorded.
Reconciliation cannot restore access to an expired photo. Missing files
remain distinguishable. See [operator instructions](../../README.md#automatic-photo-retention).

## Physical integration and safety

The current [sensor firmware](../../firmware/arduino/vehicle_sensor/vehicle_sensor.ino)
treats three missing echoes as clearance. The [serial bridge](../../apps/api/app/services/sensor_service.py)
only increments an in-memory detection counter. The [browser](../../apps/web/src/hooks/use-inspection.ts)
can collapse jumps and consume triggers while busy. These mechanisms support
Inspection. A counter increment, missing echo, command acknowledgment or
elapsed timeout cannot prove passage or safe closure.

- Give one processor ownership of each lane. Correlate observations by lane,
  device, boot identity, sequence, event type, occurrence time and attempt.
  Deduplicate replays, flag gaps, restarts and stale telemetry. Preserve
  unacknowledged passage evidence across interruptions or hold the lane for
  physical reconciliation. Do not interpret telemetry silence as clearance.
- Validate approach and passage sensor order against site geometry. Test
  reversing, stopping, side-by-side motorcycles and tailgating. A second
  vehicle cannot reuse the first authorization. Hold ambiguous sequences.
- Bind each opening authorization to a visit, direction, lane, expiry and
  unique command. Verify controller position and fresh authorization before a
  bounded retry. If acknowledgment is lost, query physical state first.
  Never replay expired commands after restart.
- Require controller-local obstruction protection, position feedback, safe
  behavior on communication or power loss and independent emergency release.
  Closing requires a verified safe area. No browser, timeout or admin override
  may bypass anti-crush protection. The existing [barrier sketch](../../firmware/arduino/barrier_controller/barrier_controller.ino)
  is a placeholder. Commissioning and safety acceptance are separate from software tests.

## Deployment and recovery

Staff inspect retained evidence at `GET /api/reviews/{scope}/{subject_id}`.
The scope identifies a visit or an independent plate attempt. Posting a
decision to the same resource locks the subject, checks the current revision
and role, and appends the actor, time, evidence reference, reason, before/after
values and outcome to `parking_reviews`. A hold blocks further changes to
that subject until an admin reviews it. Closing a duplicate read leaves the
earlier visit intact. Correction requires fresh validation under the
reviewer's identity.

Entry recovery replays a definitive stored observation through the visit
service with the original observer, timestamp and terms. The review event
records the staff member who applied it in the same transaction. A timeout
without a definitive outcome supports verified non-entry or escalation.
There is no API to supply an invented crossing, authorize a barrier during
recovery, or edit a completed payment.

Keep staff authentication, application assets, inference, pricing, membership,
visits and storage available on the local network. Preserve invitation-only
roles, session revocation, configured origin and CSRF checks from
[request security](../../apps/api/app/core/security.py). Use local HTTPS for
camera contexts outside localhost. A secure gateway can expose the authenticated
application to remote admins. Keep PostgreSQL, serial interfaces, evidence
directories and device control private. Remote administration does not confer
permission to move a barrier. Validate local name resolution, certificate trust
and sign-in during a WAN outage. A shared canonical hostname is one option
for the application's current single-origin policy.

| Failure | Allowed operation | Condition for recovery |
| --- | --- | --- |
| Internet loss | Continue local capture, cash, Rp0 and history. Remote access and off-site transfers can pause. | Resume remote services and verify backup lag. |
| Camera, ANPR or approach sensor fault | Use a verified manual plate or manual capture. Flag degraded operation. | Verify a fresh frame, model response or fresh telemetry before automatic capture resumes. |
| Passage uncertain or barrier fault | Preserve the current visit and any receipt. Hold automation on that lane. | Staff verify actual movement and controller state. Retry safely, confirm an observed outcome or escalate. |
| Database commit fails after passage | Keep the committed pending record and retain the observed event outside the failed transaction. If unavailable, record manual evidence. | Replay the event once with the actual passage time and effective terms or escalate. A database rollback cannot undo physical movement. |
| LAN, authentication, backend or database unavailable | Suspend automated access. Use the site's manual emergency procedure and independent safety release when required. | Verify local service health, reconcile records, then explicitly restore each safe lane. |

Manual records need a unique reference, direction, verified plate if available,
observed time, cash custody and amount, actor, reason and evidence. On recovery,
compare actual lane and gate state with open visits, unresolved attempts,
receipts and manual records. Reconcile in occurrence order, deduplicate references,
resolve uncertainty and audit decisions. Escalate missing evidence or conflicting
terms. A restart alone cannot clear an exception or trigger opening.

Encrypt off-site backups of the database and retained evidence. Exercise restore
with the matching file references. Reapply deletion rules before restoring
access to images. Keep model artifacts, captures, secrets and backup files out
of source control.

## Release gates

The [PRD acceptance criteria](../product/PRD.md#software-mvp-acceptance-criteria)
describe observable outcomes. These stages order dependencies, not completed work.

| Stage | Gap to close | Minimum proof before advancing |
| --- | --- | --- |
| 1. Visit foundation | Implemented in the API and PostgreSQL | [Visit tests](../../tests/test_visits.py) cover the transition matrix, replay, concurrent writes, migration compatibility and rollback. |
| 2. Entry | Identification, authorization and simulated passage are implemented. | Simulate admission, reversal, conflicts, entry-time terms and delayed confirmation. Verify registration, audit and selected evidence. |
| 3. Checkout | Exit matching, frozen bills and verified unpaid cancellation are implemented. | Verify frozen totals, price changes, membership boundaries, cancellation and re-checkout from original entry. |
| 4. Settlement and departure | Parking receipts, cash reconciliation and simulated departure are implemented. | Race cash submission with cancellation, lose responses, replay Rp0 and confirm passage after a barrier fault or timeout. |
| 5. Recovery | Audited exception review, admin holds and recovery from saved entry observations are implemented. | Exercise supported recovery, admin escalation, role denials, restart reconciliation and audited manual decisions. |
| 6. Evidence | Private retention and cleanup | Race expiry with holds, deny unauthorized reads and recover from file failures. |
| 7. Software MVP | End-to-end verification | Pass AC-01–20 and RC-01–15 with simulated hardware. Check session cleanup and accessibility. Keep baseline regression checks green. |
| 8. Hardware pilot | No validated physical passage or control | Exercise real cameras, timing, two sensors per lane, position feedback, reversal, obstruction, stale commands, power failure and emergency release in a controlled setting. Obtain site safety sign-off before live operation. |
| 9. Production | Local development environment | Test local operation without Internet, secure gateway isolation, backups and restore, power protection, emergency procedures, privacy controls and capacity at expected concurrent load. |
| 10. Later work | QRIS, ticket exceptions, financial grace periods | Specify payment verification, lost-ticket identity and financial adjustments separately before enabling these capabilities. |

### Measurements and unresolved decisions

- Calibrate recognition thresholds, retry limits and timeouts using representative
  vehicles, lighting and camera positions. Track false acceptance (including
  wrong-member matches), unreadable plates, operator intervention, duplicate
  events, unmatched exits and recovery time. No accuracy or latency target
  has been validated. Measure both lanes from trigger to decision, including
  queueing, capture and network time. Inference is currently serialized per
  service instance and reported processing time excludes waiting for the lock.
- Before live deployment, specify device trust and clock tolerance, sensor
  placement and sequence criteria, controller safety behavior and retry limits.
  Choose the gateway, backup frequency, restore objectives and storage alarms.
- Confirm the site's authorization procedure for missing evidence, disputed
  cash, exceptional access and continued parking after settlement. Define
  financial and audit retention, backup expiry, image access and privacy
  obligations separately from the 30-day image default. These open items do
  not grant an admin unrestricted override.
