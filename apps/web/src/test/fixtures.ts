import type {
  AnprResult,
  SensorStatus,
  AuthSession,
  MembershipEnrollment,
} from "@/lib/api";

export const sensorStatus: SensorStatus = {
  enabled: false,
  connected: false,
  port: null,
  event_id: 0,
  last_event: "disabled",
  distance_cm: null,
  last_seen_at: null,
  last_error: null,
};
export const imageBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfukAAAAASUVORK5CYII=";
export const anprResult: AnprResult = {
  detections: [
    {
      index: 1,
      plate_text: "B1497LK",
      status: "ACCEPT",
      detection_confidence: 0.95,
      ocr_confidence: 0.96,
      ocr_latency_ms: 12.5,
      ocr_variant: "original",
      geometry_method: "bounding_box",
      ocr_candidates: [],
      bounding_box: [1, 2, 30, 20],
      crop_image_base64: imageBase64,
    },
  ],
  detection_count: 1,
  processing_ms: 25,
  image_width: 100,
  image_height: 100,
  annotated_image_base64: imageBase64,
  devices: { detector: "cpu", recognizer: "cpu" },
};

export const authSession: AuthSession = {
  user: {
    id: "a9d36526-9e1e-432b-bcca-1a232d9d5c24",
    email: "admin@example.com",
    display_name: "Test Admin",
    role: "admin",
    active: true,
    created_at: "2026-11-19T00:00:00Z",
    updated_at: "2026-11-19T00:00:00Z",
  },
  csrf_token: "mock-csrf-token",
  expires_at: "2099-11-19T12:00:00Z",
};

export const membershipEnrollment: MembershipEnrollment = {
  plate: "B1497LK",
  customer_name: "Ayu",
  expected_vehicle_version: null,
  request_id: "8c8b5069-3898-44af-9410-aef0b6b7cbdb",
  expected_configuration_version: 1,
  quote_date: "2026-11-21",
  payment_confirmed: true,
};
