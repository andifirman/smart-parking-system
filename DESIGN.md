---
"name": "Smart Parking"
"description": "A camera-first, flat inspection console for plate recognition."
"colors":
  "background": "#f3f3f0"
  "foreground": "#20272b"
  "card": "#ffffff"
  "primary": "#20272b"
  "primary-foreground": "#ffffff"
  "muted": "#e9eceb"
  "muted-foreground": "#58636a"
  "border": "#d6dbdb"
  "ring": "#465e6c"
  "destructive": "#ac2922"
  "destructive-soft": "#fff0ee"
  "success": "#226544"
  "success-soft": "#e8f3eb"
  "warning": "#825b0b"
  "warning-soft": "#fff3d8"
  "camera-background": "#171d21"
  "camera-foreground": "#edf1f3"
  "camera-muted": "#aebac2"
  "camera-live": "#83d49c"
"typography":
  "title":
    "fontFamily": "Public Sans Variable, sans-serif"
    "fontSize": "18px"
    "fontWeight": 600
    "letterSpacing": "-0.025em"
  "body":
    "fontFamily": "Public Sans Variable, sans-serif"
    "fontSize": "0.875rem"
    "lineHeight": "1.25rem"
  "label":
    "fontFamily": "Public Sans Variable, sans-serif"
    "fontSize": "0.875rem"
    "fontWeight": 500
    "lineHeight": "1.25rem"
  "status":
    "fontFamily": "Public Sans Variable, sans-serif"
    "fontSize": "0.75rem"
    "fontWeight": 500
    "lineHeight": "1rem"
  "caption":
    "fontFamily": "Public Sans Variable, sans-serif"
    "fontSize": "11px"
  "plate":
    "fontFamily": "JetBrains Mono Variable, monospace"
    "fontSize": "clamp(22px, 2.6vw, 34px)"
    "fontWeight": 600
    "lineHeight": 1.3
    "letterSpacing": "-0.025em"
  "measurement":
    "fontFamily": "JetBrains Mono Variable, monospace"
    "fontSize": "11px"
"rounded":
  "none": "0"
  "sm": "0.1875rem"
  "md": "0.25rem"
  "lg": "0.375rem"
  "xl": "0.5rem"
"spacing":
  "4": "4px"
  "6": "6px"
  "8": "8px"
  "10": "10px"
  "12": "12px"
  "14": "14px"
  "16": "16px"
  "20": "20px"
  "24": "24px"
  "28": "28px"
"components":
  "button-primary":
    "backgroundColor": "{colors.primary}"
    "textColor": "{colors.primary-foreground}"
    "typography": "{typography.label}"
    "rounded": "{rounded.lg}"
    "padding": "0 0.75rem"
    "height": "2.5rem"
  "button-outline":
    "backgroundColor": "{colors.background}"
    "textColor": "{colors.foreground}"
    "typography": "{typography.label}"
    "rounded": "{rounded.lg}"
    "padding": "0 0.75rem"
    "height": "2.5rem"
  "button-secondary":
    "backgroundColor": "{colors.muted}"
    "textColor": "{colors.foreground}"
    "typography": "{typography.label}"
    "rounded": "{rounded.lg}"
    "padding": "0 0.75rem"
    "height": "2.5rem"
  "button-ghost":
    "backgroundColor": "transparent"
    "textColor": "{colors.foreground}"
    "typography": "{typography.label}"
    "rounded": "{rounded.lg}"
    "padding": "0 0.75rem"
    "height": "2.5rem"
  "button-destructive":
    "backgroundColor": "color-mix(in oklab, #ac2922 10%, transparent)"
    "textColor": "{colors.destructive}"
    "typography": "{typography.label}"
    "rounded": "{rounded.lg}"
    "padding": "0 0.75rem"
    "height": "2.5rem"
  "button-link":
    "backgroundColor": "transparent"
    "textColor": "{colors.primary}"
    "typography": "{typography.label}"
    "rounded": "{rounded.lg}"
    "padding": "0 0.75rem"
    "height": "2.5rem"
  "input":
    "backgroundColor": "transparent"
    "textColor": "{colors.foreground}"
    "rounded": "{rounded.lg}"
    "padding": "0.25rem 0.625rem"
    "height": "2rem"
    "width": "100%"
  "source-tabs":
    "backgroundColor": "transparent"
    "textColor": "{colors.foreground}"
    "typography": "{typography.label}"
    "rounded": "{rounded.none}"
    "height": "2rem"
    "padding": "3px"
  "badge-accept":
    "backgroundColor": "{colors.success-soft}"
    "textColor": "{colors.success}"
    "typography": "{typography.status}"
    "rounded": "{rounded.sm}"
    "padding": "0.125rem 0.5rem"
    "height": "1.25rem"
  "badge-review":
    "backgroundColor": "{colors.warning-soft}"
    "textColor": "{colors.warning}"
    "typography": "{typography.status}"
    "rounded": "{rounded.sm}"
    "padding": "0.125rem 0.5rem"
    "height": "1.25rem"
  "badge-reject":
    "backgroundColor": "{colors.destructive-soft}"
    "textColor": "{colors.destructive}"
    "typography": "{typography.status}"
    "rounded": "{rounded.sm}"
    "padding": "0.125rem 0.5rem"
    "height": "1.25rem"
  "inspection-console":
    "backgroundColor": "{colors.card}"
    "textColor": "{colors.foreground}"
    "rounded": "{rounded.none}"
  "live-status":
    "backgroundColor": "{colors.camera-background}"
    "textColor": "{colors.camera-foreground}"
    "padding": "6px 8px"
---

# Design System: Smart Parking

## Overview

**Creative North Star: "The Inspection Worksheet"**

Smart Parking is a camera-first inspection worksheet: one live viewer, an attached action strip, and a ruled latest-recognition column. Neutral surfaces, ink controls, and compact status labels put the next capture and its answer ahead of dashboard decoration.

This code-led direction replaces the rejected sage palette and stack of rounded cards. Public Sans and JetBrains Mono remain; evidence, clear controls, and direct English copy provide the identity. No image composition was commissioned: the user chose to build and judge the direction in the application.

**Key Characteristics:**
- Camera and sensor operation first; image upload is secondary.
- One flat console with attached controls and ruled information.
- Plate status and text precede captured evidence.
- Readable live-video labels, visible focus, and compact responsive layouts.

Implementation authority: `apps/web/src/styles.css`, the local button/badge/tabs/input components, and `apps/web/src/pages/inspection.tsx`. These tokens describe the implemented console, replacing the rejected card world.

Final reviewer verdict: **ship the revised direction**. The two findings—phone answers appearing below captured evidence and live labels losing contrast on bright footage—are resolved in the final screenshot/source verdict pass. Review images: `desktop.png`, `app-pane.png`, `mobile.png`, `camera-desktop.png`, `camera-app-pane.png`, and `camera-mobile.png` (all paths relative to `.impeccable/review/`). Populated images use a synthetic Chrome camera green test pattern and mocked one-pixel frame/crop fixtures; they demonstrate layout and state handling, not real vehicle recognition. Handoff checks: 21 browser cases, then 6 affected camera/viewport cases after review fixes; 11 frontend unit tests, lint, and build pass. The final accessibility-only change makes the Stop camera button's accessible name match its visible text. This redesign used mocked recognition. Representative-image accuracy and physical sensor/camera hardware were not revalidated; prior CPU model loading and blank-frame inference checks are recorded in docs/engineering/VERIFICATION.md. These results describe this handoff, not a continuing guarantee.

## Colors

Ink actions sit on warm-neutral canvas and white working surfaces. Green, amber, and red indicate operational or recognition states; they are not a decorative brand accent. Frontmatter preserves the source hex values.

### Primary

- **Console ink** (`primary`): capture/analyze actions and text selection. `primary-foreground` supplies white action text.

### Neutral

- **Worksheet canvas** (`background`): the page and resting outline controls.
- **Reading ink** (`foreground`): headings, plate text, and primary information.
- **Working white** (`card`): header, attached control strip, and result column.
- **Utility gray** (`muted`): evidence backplates, skeletons, and control hover states.
- **Secondary slate** (`muted-foreground`): supporting copy and measurement labels.
- **Ruled gray** (`border`): the console boundary and internal separators.
- **Focus slate** (`ring`): keyboard outlines and control focus rings.
- **Video well / video white / video slate** (`camera-background`, `camera-foreground`, `camera-muted`): locally scoped preview contrast. This dark viewing area is functional video chrome, not a second page theme.

### Semantic states

- **Ready green** (`success`, `success-soft`): ACCEPT and ready/armed indicators.
- **Review amber** (`warning`, `warning-soft`): REVIEW and model-unavailable indicators.
- **Failure red** (`destructive`, `destructive-soft`): REJECT, failed actions, and invalid input.
- **Live green** (`camera-live`): the small live indicator, accompanied by Camera live text.

**The Status in Words Rule.** Color reinforces a written state. ACCEPT describes plate-format and confidence checks, never authorization to enter.

## Typography

**Interface Font:** Public Sans Variable, sans-serif fallback.

**Plate / Mono Font:** JetBrains Mono Variable, monospace fallback.

The interface is compact and practical. Public Sans labels operations; JetBrains Mono gives plate strings and returned measurements a clear, distinct voice. There is no hero-scale display text.

### Hierarchy

- **Title:** `title`; the inspection heading becomes 16px below the stacking cutoff. Identity is 15px, reducing to 14px on phones.
- **Body / labels:** `body` and `label`; controls use medium weight. Result headings are 13px and supporting detail rows are 12px.
- **Status / caption:** `status` for badges; `caption` for returned metadata and footnotes. Status text retains the actual ACCEPT, REVIEW, and REJECT labels.
- **Plate:** `plate`; a responsive semibold mono string, explicitly 32px on phones. Long values wrap rather than forcing overflow.
- **Measurement:** `measurement`; latency, camera dimensions, and sensor distance. Confidence and numeric details use tabular numbers.

**The Answer First Rule.** Within each recognition record, show status and plate text before image evidence; retain this order on phones.

## Layout

Authenticated pages sit beside a 208px sticky left sidebar at widths of 1024px
and above. Below 1024px, a Menu button opens a 280px left drawer; the closed drawer
uses no workspace width. The page canvas retains its warm-neutral background.
The body content sits on its own white surface with a restrained border and
six-pixel corners, inset 24px from the workspace edges (12px on smaller screens).
This surface follows the content height. Public sign-in and invitation/reset
pages stay standalone, with their form content on a white bordered panel using
the same six-pixel corners. Authentication panels have 28px padding on desktop
and 24px on smaller screens.
A compact white app bar within the workspace has a 60px minimum height, with 12px vertical and 28px horizontal padding. The main area is centered at a maximum width of 1600px and uses 24px top, 28px horizontal, and 16px bottom padding. The console is one square bordered grid: a shrinkable viewer/workspace beside a fixed result rail, with no gap between them.

The result rail is 320px by default, 260px at widths of 1100px and below, and 220px at 760px and below. At 599px and below, the console stacks into one column: short camera stage and actions, then recognition. The side-by-side composition therefore remains at 600px and above, including the 638px app pane. At the 1100px breakpoint, main padding is 20px; phones use 16px vertical and 12px horizontal padding. The supported minimum page width is 320px.

The source toolbar joins the viewer directly. The preview keeps a 16:10 aspect ratio; video and uploaded images use contained media. Capture controls attach immediately below, followed by a sensor strip with a 48px minimum height. Controls wrap in groups. At 760px and below, camera actions take a full row; the phone layout returns them to natural wrapping. Long source names and plate values wrap inside a shrinkable rail.

Result records start with status and confidence, then plate text, plate crop, and details. Captured-frame evidence follows records in camera mode, capped at 164px high or 200px on phones; plate crops are capped at 96px. Small repeated gaps are 6–12px, ordinary inset is 16px, and larger worksheet spacing is 20–28px. The footer stays quiet and loses its secondary label on narrow screens.

## Elevation & Depth

The active inspection surface is flat, with one-pixel boundaries and internal rules. No drop shadows lift the console, viewer, or result column. The dark preview well isolates footage; its live label uses an opaque backing so bright imagery cannot erase the text. Focus uses the slate ring, with a two-pixel global outline and three-pixel translucent control rings. The unused library Card remains a separate primitive; its existing subtle ring is not a reason to rebuild this console as cards.

**The Flat Console Rule.** Use ruled boundaries and tonal contrast for the inspection surface; do not separate every function into a floating card.

## Shapes

The worksheet, viewer, action strip, and result column are square and continuous. Standard buttons and inputs use a modest six-pixel corner (`lg`); smaller controls use four-pixel corners (`md`). Status badges have compact three-pixel corners (`sm`), not pills. The local library retains an eight-pixel `xl` corner; it does not define the inspection console. Only the small live dot is circular.

## Components

### Buttons

Direct, legible operational controls. Default buttons are 40px high with 12px horizontal padding, six-pixel corners, and 14px medium text. Inline icons reduce the adjoining inset to 10px. Small utility buttons are 28px high; size variants remain defined in the local library rather than inferred from their names.

Primary uses ink with white text and an 80%-opacity ink hover. Outline uses canvas, a visible border, and muted hover. Secondary uses utility gray; ghost is transparent with muted hover; destructive uses a soft failure tint; link uses ink with an underline on hover. Keep the existing focus rings, one-pixel pressed translation, invalid state, and 50% disabled opacity. Unavailable capture/sensor actions stay disabled. Loading actions retain written labels.

### Inputs / Fields

The upload source uses the native file picker with its visible Vehicle image label and format/size helper. The input is 32px high, with six-pixel corners, a border, and 10px horizontal padding. Text is 16px below 768px and 14px above. Validation accepts JPEG, PNG, WEBP, or BMP up to 12 MB and combines a written error with invalid styling. The upload tab is force-mounted and hidden when inactive, preserving the native file selection across source changes.

### Chips / Tags

ACCEPT, REVIEW, and REJECT are 20px-high informational labels with 12px medium text, soft semantic fill, and a 20%-opacity semantic border. Use the small square-corner silhouette. They report recognition states and are not filters.

### Cards / Containers

Use the square bordered inspection console and ruled result records for this surface. Empty, pending, no-detection, and error content belongs inside the same structure. Keep evidence contained and undistorted. A library Card exists but is not used in this page's composition; do not reintroduce the rejected repeated-card arrangement.

### Navigation

Camera is the default source, Upload image the secondary line tab. The selected source uses a thin ink underline rather than a filled segmented pill. Preserve Radix keyboard behavior and visible focus. Switching away from Camera stops the stream and disarms the sensor. Stop camera is an explicitly written control with the same accessible name as its visible label. The desktop sidebar holds identity, Parking operations, Inspection, Vehicles, Memberships, admin-only Pricing and Users, Account, and
Sign out. User identity and role sit above the account controls at the bottom.
Active destinations use a written label, a muted rectangular background, and an
ink left rule. The workspace header holds the page name and model status. Below
1024px, Menu opens the same links in an accessible left drawer, which closes on
navigation, Escape, or resizing to desktop. A focus-revealed skip link targets the
page content.

The Camera panel has an explicit Capture mode selector using the local shadcn
single ToggleGroup: Entry or Exit, with keyboard arrow/space support. Keep it
above the viewer and label the returned capture direction. A ruled plate-review
form sits with recognition before the captured frame: prefill one detection,
offer choices for multiple plates, and allow correction/manual input. Retain the
original recognized text, status and evidence. A prepared plate is explicitly
local; do not imply a recorded visit or departure. Mode changes clear drafts and
cancel stale results while keeping the live camera available.

### Capture → record

The live feed remains present while capture updates the latest status, prominent plate text, crop, and annotated frame. The live label is light text over opaque video-well ink with a small green dot and mono dimensions. Camera off, permission waiting, live, sensor armed/disarmed, pending, no-detection, and failures have written states. Recognition updates use a polite live region; failures use alerts. Details expand through a native disclosure.

Motion is operational only: default library transitions are 150ms; loading spinners and skeletons indicate pending work. Reduced-motion preference removes animation and transitions and disables smooth scrolling. Retain written pending labels when animation is absent.

## Do's and Don'ts

### Do:
- **Do** reuse the semantic CSS tokens and local components.
- **Do** keep the camera, next capture action, and latest answer visible in the available space.
- **Do** contain evidence without distorting its aspect ratio and keep status and plate text before the captured frame.
- **Do** give live labels an opaque backing and pair semantic colors with written status.
- **Do** preserve keyboard focus, native file selection, explicit error states, and reduced-motion behavior.

### Don't:
- **Don't** restore the rejected sage dashboard or nested stacks of rounded cards.
- **Don't** turn ACCEPT into vehicle-entry authorization or invent operational metrics.
- **Don't** add navigation, analytics, or capabilities the product does not implement.
- **Don't** mistake synthetic camera fixtures or mocked results for real recognition or hardware evidence.


## Account surfaces

Authentication follows the same neutral, flat worksheet. Sign-in, invitation, and
reset forms use a narrow column with written states and password visibility
controls. The account screen shows identity and password change. Admin-only user
management uses ruled tables with compact status badges, an invitation form, and
a one-time link field with copy feedback. Deactivation requires confirmation.
Table rows reflow into ruled records on phones, keeping identity and controls together. Account navigation
and session loss release camera tracks; private results do not survive sign-out.

Vehicle records reuse the same ruled tables and white content surface. Page
headings use the existing account-page size (26px), section headings use 16px,
and plate cells use 13px mono text. Registration sits above search and records;
edit and history open in right-side drawers. Rows reflow on phones. Closing a
drawer returns keyboard focus to its row action.

Pricing uses Parking and Membership line tabs within the same white panel.
Parking retains its ruled sections: the current default, an
inline create/edit form, saved rules, and an optional history section. Keep the
selected default explicit in words. Rate names wrap on narrow screens; numeric
values use tabular figures. No capacity metrics or decorative charts are added.

The Membership tab presents one shared fee, fixed-day validity and parking
benefit in the same two-column form pattern, stacking fields on phones. Retain
explicit unconfigured/loading/error states, a current-settings summary, and
version history with actors. No package cards or per-vehicle benefit controls.

Memberships is the staff enrollment/renewal worksheet: plate lookup above the
selected record, followed by a searchable status-filtered list. Show the quoted
fee and inclusive validity dates before a labeled cash-confirmation checkbox;
zero fees explicitly say No payment required. Keep suspension/resume controls
admin-only with confirmation. Payments and status history use line tabs and
ruled records; payment date filters use labeled native date inputs and Jakarta
dates. Fields and records wrap on phones. Retained uncertain saves show a single
retry action and block another payment until resolved. Preserve written
loading/error/empty states and clear private retry data on session loss.
