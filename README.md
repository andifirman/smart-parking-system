# Smart Parking System

A local license-plate inspection application with image uploads, webcam captures,
YOLO detection/segmentation, PaddleOCR recognition, and an optional Arduino
vehicle-presence trigger. `ACCEPT` is a recognition result, not permission to enter.
Vehicle authorization, parking records, authentication, RTSP, and barrier control
are future work.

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

## Develop and run

```sh
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Turborepo starts Vite and
FastAPI; Vite proxies `/api` and `/health` to the API at port 8000. Requests use
relative URLs, so there is no frontend API secret or cross-origin configuration.

For the built, single-address application:

```sh
npm run build
npm start
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). FastAPI serves the build
and assets. Build before starting or restart the API after the first build.
API endpoints still work without a frontend build; `/` then returns a helpful 503.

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

Browser tests use fake camera input and mocked API results; they do not require
model weights or attached hardware. The API tests also use fake recognition.
The original image geometry tests exercise OpenCV in the real Python environment.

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
The service loads models lazily, prevents duplicate concurrent initialization,
and serializes inference without blocking sensor polling.

`ANPR_DETECTION_THRESHOLD`, `ANPR_ACCEPT_THRESHOLD`, and
`ANPR_REVIEW_THRESHOLD` can be overridden in `.env`. Thresholds are provisional
and require calibration against representative validation data. Inference uses
CUDA when available, otherwise CPU; this migration does not change model logic.

## Camera and Arduino trigger

The workspace opens on the **Camera** tab. Choose **Start camera** and grant
browser permission, then use **Capture & analyze** manually or **Arm sensor** for
vehicle triggers. **Stop camera** and switching to **Upload image** both release
the camera and disarm the sensor. The latest plate and evidence appear alongside
the viewer on wider screens, or immediately below it on a phone.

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
`APP_ENV=development`. Keep the API bound to loopback; this prototype has no user
authentication and is not a deployment-ready access-control service.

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
