"""Response contracts shared with the frontend through OpenAPI."""

from typing import Literal

from pydantic import BaseModel


class Devices(BaseModel):
    detector: str
    recognizer: str


class SensorStatus(BaseModel):
    enabled: bool
    connected: bool
    port: str | None
    event_id: int
    last_event: str
    distance_cm: float | None
    last_seen_at: str | None
    last_error: str | None


class HealthReady(BaseModel):
    status: Literal["ok"]
    models_loaded: Literal[True]
    devices: Devices
    sensor: SensorStatus


class HealthDegraded(BaseModel):
    status: Literal["degraded"]
    models_loaded: Literal[False]
    detail: str


class OcrCandidate(BaseModel):
    variant: str
    text: str
    confidence: float


class Detection(BaseModel):
    index: int
    plate_text: str
    status: Literal["ACCEPT", "REVIEW", "REJECT"]
    detection_confidence: float
    ocr_confidence: float
    ocr_latency_ms: float
    ocr_variant: str
    geometry_method: Literal["bounding_box", "segmentation_rectified"]
    ocr_candidates: list[OcrCandidate]
    bounding_box: tuple[int, int, int, int]
    crop_image_base64: str


class AnprResult(BaseModel):
    detections: list[Detection]
    detection_count: int
    processing_ms: float
    image_width: int
    image_height: int
    annotated_image_base64: str
    devices: Devices
