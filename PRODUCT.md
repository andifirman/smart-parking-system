# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Developers and parking operators inspecting vehicle plate recognition locally.

## Product Purpose

Capture or upload a vehicle image and review plate text with visual evidence.

## Operating Context

Local browser and Python host, optional Arduino Nano/HC-SR04 over USB serial.
Camera access requires localhost or HTTPS. Hardware and model assets are optional
for interface development, but required for real recognition and sensor checks.

## Capabilities and Constraints

Image uploads, browser webcam frames, sensor-triggered still captures, recognition
confidence and annotated evidence. Preserve the recognition pipeline and serial
calibration. ACCEPT does not authorize entry. Email/password authentication and
invitation-only admin/operator accounts use PostgreSQL. Admins share one-time
invitation and password-reset links manually. No parking sessions, IP-camera
ingestion, or barrier control is implemented.
Staff can register plates with optional customer names, search vehicle records,
and view change history. Admin plate corrections require a recorded reason.
Registration does not authorize entry or create a membership or parking visit.
Admins manage named flat or configurable minute/hour block rates in Pricing and
select one default for all vehicles. Earlier terms and actors remain in history.
Pricing also includes one shared membership fee, fixed-day period and Free,
fixed-amount or integer-percentage benefit, with versioned settings history.
Visit billing, membership enrollment/renewal and payments are still pending.

## Primary Workflow

Camera and sensor operation leads the interface. Image upload is the secondary
source. Keep the camera and capture action immediately visible, with the latest
plate and evidence beside the viewer when space allows. The user rejected the
previous stack of rounded dashboard cards and repetitive explanatory copy.
A left sidebar provides Inspection, Vehicles, admin-only Pricing and Users, Account, and Sign out on
desktop. Below 1024px, a Menu button opens the same navigation in a drawer.

## Brand Commitments

Smart Parking. Clear, direct operational language and English interface copy.

## Evidence on Hand

Source and automated tests. No committed datasets, model weights, accuracy results,
or hardware verification evidence. Never invent operational metrics.

## Accessibility & Inclusion

Keyboard access, visible focus, readable status text, and responsive layouts.
