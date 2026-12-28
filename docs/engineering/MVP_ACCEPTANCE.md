# PRK-18 · Software MVP acceptance

On 28 December 2026, all 20 acceptance and 15 recovery criteria passed at
the simulated hardware stage. No software failures remained open in this run.
The [PRD](../product/PRD.md#software-mvp-acceptance-criteria) defines the outcomes.

## Evidence and reproduction

| Run | Result |
| --- | --- |
| [Python](../../tests/) with isolated PostgreSQL schemas | 287 passed |
| Web unit tests | 27 passed |
| [Playwright](../../apps/web/e2e/) with mocked HTTP and camera | 207 passed across 1440×1000, 638×830 and touch-emulated 390×844 |
| [Integrated browser](../../tests/integration/mvp.mjs) with [database assertions](../../tests/integration/mvp_browser.py) | 1 passed across four API processes |
| Build, Ruff, ESLint, OpenAPI drift, Alembic upgrade and metadata check | Passed |

The browser regression run covered Inspection, Operations, vehicle records,
pricing, memberships and authentication, including keyboard navigation and
session isolation. After strengthening the sensor reset and cash handover
assertions, all three affected browser cases and all 24 checkout tests passed again.

Use the repository setup with Node 22, Python 3.12, local detector and OCR
artifacts, Chrome and a dedicated local PostgreSQL database. Export
`TEST_DATABASE_URL` first. Without it pytest skips database tests.
Run from the repository root on a POSIX host with socket inheritance.

```sh
export PLAYWRIGHT_CHANNEL=chrome
npm run build --workspace @parking/web
npm run test --workspace @parking/web
npm run test:e2e -- --workers=4
.venv/bin/python -m pytest -q
.venv/bin/python -m pytest -q -s tests/integration/mvp_browser.py
```

The opt-in run used Chrome 159.0.8154.113, PostgreSQL 14.18 and the built UI
served by FastAPI. Canvas video supplied synthetic plates to local YOLO and
PaddleOCR. The browser used the simulated sensor and lane controls. The API
used a temporary evidence directory and no serial port. Two authenticated
browser contexts competed for the same bill. Seven captures had stored
checksums. The four phases below refer to that run. Other evidence names
identify tests under `tests/` or `apps/web/e2e/`.

## Acceptance

| ID | Result | Evidence |
| --- | --- | --- |
| AC-01 | Pass | `test_entry_waits_for_default_and_never_registers_unknown_plate` and `test_two_browsers_one_effect` defer registration until passage and apply it once. |
| AC-02 | Pass | The restart and discount phases stored the same vehicle ID for both D161AA visits. |
| AC-03 | Pass | `test_timeout_requires_review_reversal_cancels_without_registration` retains the reversal reason. The outage phase left D189AA cancelled without settlement. |
| AC-04 | Pass | `operations.spec.ts` counted one capture across two arrivals and retained the draft plate. |
| AC-05 | Pass | `test_entry_conflicts_in_all_open_states_and_replay_after_departure` rejects another attempt for an occupied plate. |
| AC-06 | Pass | `test_entry.py` applies verification, default rate and occupied identity checks to manual input. |
| AC-07 | Pass | `test_unverifiable_is_final` prevents advancement of an unreadable attempt. |
| AC-08 | Pass | `test_ambiguous_reads_cannot_advance_automatically` and browser capture modes require operator resolution. |
| AC-09 | Pass | `test_started_blocks` covers exact and partial blocks. `test_flat_and_original_member_terms` applies a flat fee once. |
| AC-10 | Pass | The restart phase stored one NO_PAYMENT_REQUIRED receipt for Rp0 and exposed no cash action. |
| AC-11 | Pass | `test_flat_and_original_member_terms` checks fixed discounts down to zero. The discount phase charged Rp9,001 after 10% off Rp10,001. |
| AC-12 | Pass | `test_jakarta_passage_freezes_effective_terms` distinguishes passage just before midnight with delayed recovery from passage at midnight. |
| AC-13 | Pass | `test_flat_and_original_member_terms` preserves the original rate and benefit across configuration changes. |
| AC-14 | Pass | `test_frozen_bill_cancel_and_reprice_from_original_entry` retains the cancelled quote. `test_stale_payment_cannot_settle_replacement_at_same_price` rejects both stale and mixed references before recording cash. |
| AC-15 | Pass | The regular phase persisted AWAITING_DEPARTURE after Rp10,001 cash settlement and a timeout. |
| AC-16 | Pass | `test_paid_fault_retry_timeout_passage_and_reentry` completes once with 119 minutes billable and 123 minutes plus one microsecond actual. |
| AC-17 | Pass | The discount phase admitted D161AA again after its free visit completed. |
| AC-18 | Pass | `test_reviews.py` exercises corrected exit revalidation, supported recovery and holds. `test_exit.py` prevents fabricated visits and charges. |
| AC-19 | Pass | `test_departure_exact_boundary_missing_and_retry` checks expiry at the boundary, file failures and retained history. |
| AC-20 | Pass | `test_retention.py` protects open and disputed evidence and races cleanup with a hold until release. |

## Recovery and concurrency

| ID | Result | Evidence |
| --- | --- | --- |
| RC-01 | Pass | `test_two_browser_sessions_only_one_opening` and `test_database_enforces_both_identities_during_concurrent_writes` enforce plate and vehicle uniqueness. |
| RC-02 | Pass | `test_concurrent_confirmation` produces a single current quote under competing requests. |
| RC-03 | Pass | The regular phase returned HTTP 200 and 409 for competing reservations and stored one receipt. `test_two_terminals_single_collection_and_settlement` also races cancellation. |
| RC-04 | Pass | `test_lost_commit_response_is_resolved_without_new_collection` recovers the committed payment by its original reference. |
| RC-05 | Pass | A fresh API process restored the timed-out visit in the queue. The restart phase required a fresh read and position confirmation before retry. |
| RC-06 | Pass | `inspection.spec.ts` and `operations.spec.ts` reset the event counter without triggering recognition or capture. The next event triggered once. |
| RC-07 | Pass | The outage phase started with a missing detector, verified D189AA manually, authorized entry and recorded reversal. |
| RC-08 | Pass | `test_paid_fault_retry_timeout_passage_and_reentry` preserves payment through a barrier fault and requires verified position for retry. |
| RC-09 | Pass | The regular phase left the timed-out vehicle pending with retry disabled. The restart phase completed it without another payment. |
| RC-10 | Pass | `operations.spec.ts` clears private rows, images and camera on session loss. `test_cash_handover_after_failure_reconciles_original_reference` expires the first session, verifies 401 and reconciles reserved or reported cash under a second user. |
| RC-11 | Pass | `test_disk_full_does_not_lose_the_read` preserves recognition. Browser review displays the missing image reason. |
| RC-12 | Pass | `test_recovery_after_failed_commit_uses_original_terms_and_observer` recovers the original passage evidence, time and terms. |
| RC-13 | Pass | `test_two_browsers_one_effect` and `test_departure.py` check duplicate passage and replay without another transition. |
| RC-14 | Pass | Local login, recognition and cash succeeded with off-origin browser requests blocked and macOS sandbox rules denying non-loopback API IP connections. |
| RC-15 | Pass | The restart phase read D171AA again, displayed the timeout without a cash action and preserved the initial settlement reference through departure. |

Browser tests also covered uploads, late responses and direction changes.
Visit, entry, exit and review API tests denied invalid transitions, stale
versions, wrong actors and unauthorized decisions.

## Limits

The host stayed connected. The API network restriction runs on macOS only.
A run elsewhere needs equivalent network isolation to reproduce RC-14.
Synthetic video and simulated passage provide no field accuracy or physical
safety evidence. Real cameras, sensors, barrier interlocks, power loss,
emergency release, restore and load testing remain separate
[release gates](../architecture/ARCHITECTURE.md#release-gates).
