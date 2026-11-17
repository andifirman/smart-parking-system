# Monorepo migration verification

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
- No authentication, database, parking-session, IP-camera, or barrier-control
  behavior was added or claimed. This remains a local recognition prototype.
