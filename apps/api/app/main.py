"""FastAPI entry point for the local Smart Parking ANPR demo."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from threading import Lock
from typing import TYPE_CHECKING
from uuid import UUID

from anyio import create_task_group
from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from dotenv import load_dotenv

from apps.api.app.core.config import get_settings
from apps.api.app.core.security import Identity, current_identity
from apps.api.app.db.session import engine_for, get_db
from apps.api.app.models.auth import User
from apps.api.app.routers.auth import router as auth_router
from apps.api.app.routers.vehicles import router as vehicles_router
from apps.api.app.routers.pricing import router as pricing_router
from apps.api.app.routers.memberships import router as memberships_router
from apps.api.app.routers.visits import router as visits_router
from apps.api.app.routers.reviews import router as reviews_router
from apps.api.app.routers.retention import router as retention_router
from apps.api.app.services.retention import schedule
from apps.api.app.schemas.auth import Liveness
from apps.api.app.schemas.operations import (
    MAX_READS,
    AttemptPublic,
    CancelCheckoutRequest,
    CaptureResult,
    CashConfirmation,
    CashReconciliation,
    CashRequest,
    CashReview,
    CheckoutRequest,
    CheckoutResult,
    DepartureSimulation,
    Direction,
    EntryRequest,
    EntryResult,
    ExitRequest,
    ExitResult,
    PlateReview,
)
from apps.api.app.services.evidence import save_capture
from apps.api.app.services.operations import (
    authorize_entry,
    cash_review,
    match_exit,
    record_capture,
    record_checkout,
    reserve_cash,
    review_plate,
    simulate_departure,
)
from apps.api.app.services.sensor_service import SensorService
from apps.api.app.schemas.responses import AnprResult, HealthDegraded, HealthReady, SensorStatus

if TYPE_CHECKING:
    from parking_vision.recognition.anpr_service import AnprService

PROJECT_ROOT = Path(__file__).resolve().parents[3]
WEB_ROOT = PROJECT_ROOT / "apps/web/dist"
load_dotenv(PROJECT_ROOT / ".env")
MAX_UPLOAD_BYTES = 12 * 1024 * 1024
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "image/bmp"}
_model_initialization_lock = Lock()

@lru_cache(maxsize=1)
def get_sensor_service() -> SensorService:
    return SensorService(
        port=os.getenv("ARDUINO_PORT"),
        baudrate=int(os.getenv("ARDUINO_BAUDRATE", "115200")),
    )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    engine = engine_for(settings.database_url)
    with Session(engine) as db:
        db.execute(select(User.id).limit(0))
    sensor = get_sensor_service()
    sensor.start()
    try:
        async with create_task_group() as workers:
            workers.start_soon(schedule, engine)
            try:
                yield
            finally:
                workers.cancel_scope.cancel()
    finally:
        sensor.stop()


production = os.getenv("APP_ENV", "development") != "development"
app = FastAPI(title="Smart Parking System", version="0.1.0", lifespan=lifespan,
              docs_url=None if production else "/docs", redoc_url=None if production else "/redoc",
              openapi_url=None if production else "/openapi.json")
app.include_router(auth_router)
app.include_router(vehicles_router)
app.include_router(pricing_router)
app.include_router(memberships_router)
app.include_router(visits_router)
app.include_router(reviews_router)
app.include_router(retention_router)


@app.middleware("http")
async def request_security(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        if request.headers.get("origin") != get_settings().origin:
            return JSONResponse({"detail": "Request origin is not allowed."}, status_code=403)
    response = await call_next(request)
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    if request.url.path.startswith(("/api/", "/health")):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(SQLAlchemyError)
async def database_unavailable(_request: Request, _exc: SQLAlchemyError):
    return JSONResponse({"detail": "Database service is unavailable. Please try again."}, status_code=503)


@app.get("/health/live", response_model=Liveness)
def liveness():
    return {"status": "ok"}
if (WEB_ROOT / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=WEB_ROOT / "assets"), name="assets")


@lru_cache(maxsize=1)
def _load_anpr_service() -> "AnprService":
    # Importing ML runtimes is expensive; schema export and API startup do not need them.
    from parking_vision.recognition.anpr_service import AnprService, AnprSettings

    detector_path = Path(
        os.getenv(
            "ANPR_DETECTOR_PATH",
            PROJECT_ROOT / "ml/weights/anpr/license_plate_yolo11n.pt",
        )
    )
    recognizer_dir = Path(
        os.getenv(
            "ANPR_RECOGNIZER_DIR",
            PROJECT_ROOT / "ml/weights/anpr/recognizer",
        )
    )
    return AnprService(
        AnprSettings(
            detector_path=detector_path,
            recognizer_dir=recognizer_dir,
            detection_threshold=float(os.getenv("ANPR_DETECTION_THRESHOLD", "0.40")),
            accept_threshold=float(os.getenv("ANPR_ACCEPT_THRESHOLD", "0.90")),
            review_threshold=float(os.getenv("ANPR_REVIEW_THRESHOLD", "0.75")),
        )
    )


def get_anpr_service() -> "AnprService":
    # lru_cache alone allows concurrent first calls to construct duplicate models.
    with _model_initialization_lock:
        return _load_anpr_service()


@app.get("/", include_in_schema=False)
@app.get("/login", include_in_schema=False)
@app.get("/invite", include_in_schema=False)
@app.get("/reset-password", include_in_schema=False)
@app.get("/account", include_in_schema=False)
@app.get("/users", include_in_schema=False)
@app.get("/vehicles", include_in_schema=False)
@app.get("/pricing", include_in_schema=False)
@app.get("/operations", include_in_schema=False)
@app.get("/memberships", include_in_schema=False)
def index() -> FileResponse:
    if not (WEB_ROOT / "index.html").is_file():
        raise HTTPException(status_code=503, detail="Frontend not built. Run npm run build, or use npm run dev.")
    return FileResponse(WEB_ROOT / "index.html")


@app.get("/health", response_model=HealthReady | HealthDegraded, dependencies=[Depends(current_identity)])
def health() -> dict[str, object]:
    try:
        service = get_anpr_service()
        return {
            "status": "ok",
            "models_loaded": True,
            "devices": service.devices,
            "sensor": get_sensor_service().status(),
        }
    except Exception as exc:
        return {"status": "degraded", "models_loaded": False, "detail": str(exc)}


async def read_image(image: UploadFile = File(...)) -> tuple[bytes, str]:
    if image.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG, WEBP, or BMP image.")
    content = await image.read(MAX_UPLOAD_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image size exceeds the 12 MB limit.")
    return content, image.content_type


@app.post("/api/anpr", response_model=AnprResult, dependencies=[Depends(current_identity)])
async def analyze_plate(upload: tuple[bytes, str] = Depends(read_image)) -> dict[str, object]:
    content, _ = upload
    try:
        def analyze() -> dict[str, object]:
            return get_anpr_service().analyze_bytes(content)

        return await run_in_threadpool(analyze)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/operations/{attempt_id}/capture", dependencies=[Depends(current_identity)])
def capture_vehicle(
    attempt_id: UUID,
    direction: Direction,
    expected_reads: int = Query(ge=0, lt=MAX_READS),
    same_vehicle: bool = False,
    raw: dict = Depends(analyze_plate),
    upload: tuple[bytes, str] = Depends(read_image),
    # Recheck the session after potentially slow recognition.
    identity: Identity = Depends(current_identity, use_cache=False),
    db: Session = Depends(get_db),
) -> CaptureResult:
    result = AnprResult.model_validate(raw)
    attempt = record_capture(
        db, attempt_id, identity.user.id, direction, expected_reads, same_vehicle, result
    )
    warning = save_capture(db, attempt, result, *upload)
    response = CaptureResult(attempt=attempt, result=result, storage_warning=warning)
    db.commit()
    return response


@app.post("/api/operations/{attempt_id}/review")
def verify_vehicle(
    attempt_id: UUID,
    body: PlateReview,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> AttemptPublic:
    attempt = review_plate(db, attempt_id, identity.user, body)
    response = AttemptPublic.model_validate(attempt)
    db.commit()
    return response


@app.post("/api/operations/{attempt_id}/entry")
def admit_vehicle(
    attempt_id: UUID,
    body: EntryRequest,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> EntryResult:
    return authorize_entry(db, attempt_id, identity.user, body)


@app.post("/api/operations/{attempt_id}/exit")
def check_exit(
    attempt_id: UUID,
    body: ExitRequest,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> ExitResult:
    return match_exit(db, attempt_id, identity.user, body)


@app.post("/api/operations/{attempt_id}/simulate-departure")
def record_departure(
    attempt_id: UUID,
    body: DepartureSimulation,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> ExitResult:
    return simulate_departure(db, attempt_id, identity.user, body)


@app.post("/api/operations/{attempt_id}/checkout")
def confirm_checkout(
    attempt_id: UUID,
    body: CheckoutRequest,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> CheckoutResult:
    return record_checkout(db, attempt_id, identity.user, body)


@app.post("/api/operations/{attempt_id}/checkout/cancel")
def cancel_checkout(
    attempt_id: UUID,
    body: CancelCheckoutRequest,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> CheckoutResult:
    return record_checkout(db, attempt_id, identity.user, body)


@app.get("/api/operations/cash-review", dependencies=[Depends(current_identity)])
def check_cash_review(
    checkout_id: UUID | None = None,
    db: Session = Depends(get_db),
) -> CashReview:
    return cash_review(db, checkout_id)


@app.post("/api/operations/{attempt_id}/checkout/reserve")
def start_collection(
    attempt_id: UUID,
    body: CashRequest,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> CashRequest:
    return reserve_cash(db, attempt_id, identity.user, body)


@app.post("/api/operations/{attempt_id}/checkout/settle")
def confirm_cash(
    attempt_id: UUID,
    body: CashConfirmation,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> CheckoutResult:
    return record_checkout(db, attempt_id, identity.user, body)


@app.post("/api/operations/{attempt_id}/checkout/reconcile")
def reconcile_cash(
    attempt_id: UUID,
    body: CashReconciliation,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> CheckoutResult:
    return record_checkout(db, attempt_id, identity.user, body)


@app.get("/api/sensor/status", response_model=SensorStatus, dependencies=[Depends(current_identity)])
def sensor_status() -> dict[str, object]:
    return get_sensor_service().status()


@app.post("/api/sensor/simulate", response_model=SensorStatus, dependencies=[Depends(current_identity)])
def simulate_sensor() -> dict[str, object]:
    if os.getenv("APP_ENV", "development") != "development":
        raise HTTPException(status_code=404, detail="Not found")
    sensor = get_sensor_service()
    sensor.simulate_detection()
    return sensor.status()
