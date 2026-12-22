# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Parking operators, administrators and developers using the local web application.

## Product Purpose

Today staff can inspect plates, manage vehicle records, configure rates and
record membership payments. The next milestone connects verified plates to
parking visits with a clear record of arrival, charges and departure.

## Operating Context

Local browser and Python host, optional Arduino Nano/HC-SR04 over USB serial.
Camera access requires localhost or HTTPS. Hardware and model assets are optional
for interface development, but required for real recognition and sensor checks.

## Capabilities and Constraints

Image uploads, browser webcam frames, sensor-triggered still captures, recognition
confidence and annotated evidence. Preserve the recognition pipeline and serial
calibration. ACCEPT does not authorize entry. Email/password authentication and
invitation-only admin/operator accounts use PostgreSQL. Admins share one-time
invitation and password-reset links manually. IP-camera ingestion and barrier
control remain pending.
Staff can register plates with optional customer names, search vehicle records,
and view change history. Admin plate corrections require a recorded reason.
Registration does not authorize entry or create a membership or parking visit.
Admins manage named flat or configurable minute/hour block rates in Pricing and
select one default for all vehicles. Earlier terms and actors remain in history.
Pricing also includes one shared membership fee, fixed-day period and Free,
fixed-amount or integer-percentage benefit, with versioned settings history.
Staff enroll and renew one membership per plate with full cash confirmation,
required customer names, Jakarta validity dates and immutable payment history.
Admins suspend/resume with recorded actor and optional reason. Browser retries
retain payment references within a session; API idempotency prevents duplicates.
The API persists visit transitions independently of login sessions. Parking
operations records Entry and Exit identification attempts, preserving original
reads and verified corrections. Another arrival cannot replace a review.
Inspection retains its separate camera and upload diagnostics. Entry validation
reserves a pending visit before issuing one software authorization. Passage,
parking billing and parking payments remain pending.

## Planned Parking Operations

The [product requirements](docs/product/PRD.md) and
[architecture specification](docs/architecture/ARCHITECTURE.md) describe the
target. Keep Inspection available for diagnostics. The software MVP uses one
webcam, explicit direction and simulated passage. Confirmed entry starts billing
and fixes the rate and membership benefit. Checkout freezes the amount. Settle
Rp0 automatically or have staff confirm full cash payment. Keep the visit open
until confirmed departure. Operators resolve supported exceptions, with admin
escalation for unresolved cases. Retain selected evidence under access controls
and configurable cleanup (30 days by default).

## Primary Workflow

Camera and sensor operation leads the interface. Image upload is the secondary
source. Keep the camera and capture action immediately visible, with the latest
plate and evidence beside the viewer when space allows. The user rejected the
previous stack of rounded dashboard cards and repetitive explanatory copy.
A left sidebar provides Parking operations, Inspection, Vehicles, Memberships, admin-only Pricing and Users, Account, and Sign out on
desktop. Below 1024px, a Menu button opens the same navigation in a drawer.

## Brand Commitments

Smart Parking. Clear, direct operational language and English interface copy.

## Evidence on Hand

Source and automated tests. No committed datasets, model weights, accuracy results,
or hardware verification evidence. Never invent operational metrics.

## Accessibility & Inclusion

Keyboard access, visible focus, readable status text, and responsive layouts.
