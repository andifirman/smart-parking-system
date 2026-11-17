import type { components } from "./api-schema";

export type AnprResult = components["schemas"]["AnprResult"];
export type SensorStatus = components["schemas"]["SensorStatus"];
export type Health =
  | components["schemas"]["HealthReady"]
  | components["schemas"]["HealthDegraded"];

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error(
      "Cannot reach the service. Check that the API is running and try again.",
    );
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : `Request failed (${response.status}). Please try again.`,
    );
  }
  if (!data)
    throw new Error(
      "The service returned an unreadable response. Please try again.",
    );
  return data as T;
}

export const healthOptions = {
  queryKey: ["health"],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    request<Health>("/health", { signal }),
  refetchInterval: 30_000,
  retry: false,
};

export const sensorOptions = {
  queryKey: ["sensor"],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    request<SensorStatus>("/api/sensor/status", { signal }),
  refetchInterval: 500,
  refetchIntervalInBackground: true,
  retry: false,
};

export function analyzeImage(image: File): Promise<AnprResult> {
  const form = new FormData();
  form.append("image", image);
  return request("/api/anpr", { method: "POST", body: form });
}

export function simulateVehicle(): Promise<SensorStatus> {
  return request("/api/sensor/simulate", { method: "POST" });
}
