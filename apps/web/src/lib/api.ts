import type { components } from "./api-schema";

export type CheckoutRequest = components["schemas"]["CheckoutRequest"];
export type CancelCheckoutRequest =
  components["schemas"]["CancelCheckoutRequest"];
export type CashRequest = components["schemas"]["CashRequest"];
export type CashReview = components["schemas"]["CashReview"];
export type CheckoutAction =
  | CheckoutRequest
  | CancelCheckoutRequest
  | CashRequest
  | components["schemas"]["CashConfirmation"]
  | components["schemas"]["CashReconciliation"];
export type CheckoutResult = components["schemas"]["CheckoutResult"];
export type DepartureSimulation = components["schemas"]["DepartureSimulation"];
export type ExitAction = CheckoutAction | DepartureSimulation;
export type ExitRequest = components["schemas"]["ExitRequest"];
export type ExitResult = components["schemas"]["ExitResult"];
export type EntrySimulation = components["schemas"]["EntrySimulation"];
export type VisitQueue = components["schemas"]["VisitQueue"];
export type VisitSummary = components["schemas"]["VisitSummary"];
export type Visit = components["schemas"]["VisitPublic"];
export type EntryRequest = components["schemas"]["EntryRequest"];
export type EntryResult = components["schemas"]["EntryResult"];
export type PlateAttempt = components["schemas"]["AttemptPublic"];
export type CaptureResult = components["schemas"]["CaptureResult"];
export type PlateReview = components["schemas"]["PlateReview"];
export type AnprResult = components["schemas"]["AnprResult"];
export type SensorStatus = components["schemas"]["SensorStatus"];
export type Health =
  | components["schemas"]["HealthReady"]
  | components["schemas"]["HealthDegraded"];

export type Vehicle = components["schemas"]["VehiclePublic"];
export type VehiclePage = components["schemas"]["VehiclePage"];
export type VehicleChanges = components["schemas"]["VehicleChangePage"];
export type ParkingRate = components["schemas"]["ParkingRatePublic"];
export type ParkingRateInput = components["schemas"]["ParkingRateInput"];
export type ParkingRatePage = components["schemas"]["ParkingRatePage"];
export type ParkingRateChanges = components["schemas"]["ParkingRateChangePage"];
export type MembershipConfiguration =
  components["schemas"]["MembershipConfigurationPublic"];
export type MembershipConfigurationInput = Omit<
  components["schemas"]["MembershipConfigurationUpdate"],
  "expected_version"
>;
export type MembershipSettings = components["schemas"]["MembershipSettings"];
export type MembershipConfigurationChanges =
  components["schemas"]["MembershipConfigurationChanges"];
export type Membership = components["schemas"]["MembershipPublic"];
export type MembershipLookup = components["schemas"]["MembershipLookup"];
export type MembershipPage = components["schemas"]["MembershipPage"];
export type MembershipEnrollment =
  components["schemas"]["MembershipEnrollment"];
export type MembershipRenewal = components["schemas"]["MembershipRenewal"];
export type MembershipPayment =
  components["schemas"]["MembershipPaymentPublic"];
export type MembershipPaymentPage =
  components["schemas"]["MembershipPaymentPage"];
export type MembershipStatusChanges =
  components["schemas"]["MembershipStatusChanges"];
export type MembershipBenefit = components["schemas"]["MembershipBenefit"];

export type User = components["schemas"]["UserPublic"];
export type AuthSession = components["schemas"]["SessionPublic"];
export type Invitation = components["schemas"]["InvitationPublic"];
export type SharedLink = components["schemas"]["LinkPublic"];
export type InvitationPreview = components["schemas"]["InvitationPreview"];
export type ResetPreview = components["schemas"]["ResetPreview"];

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let csrfToken: string | null = null;
let sessionRequests = new AbortController();
let generation = 0;

export function setApiSession(token: string | null) {
  if (token === csrfToken) return;
  sessionRequests.abort();
  sessionRequests = new AbortController();
  generation += 1;
  csrfToken = token;
}

export async function request<T>(
  url: string,
  options: RequestInit = {},
  authenticated = true,
): Promise<T> {
  const requestGeneration = generation;
  const headers = new Headers(options.headers);
  if (csrfToken && options.method && options.method !== "GET")
    headers.set("X-CSRF-Token", csrfToken);
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: "same-origin",
      signal: authenticated
        ? AbortSignal.any([
            sessionRequests.signal,
            ...(options.signal ? [options.signal] : []),
          ])
        : options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new Error(
      "Cannot reach the service. Check that the API is running and try again.",
    );
  }
  const data = await response.json().catch(() => null);
  if (
    (authenticated && requestGeneration !== generation) ||
    options.signal?.aborted
  )
    throw new DOMException("Session changed", "AbortError");
  if (!response.ok) {
    if (authenticated && response.status === 401)
      window.dispatchEvent(new Event("parking:session-lost"));
    throw new ApiError(
      typeof data?.detail === "string"
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail
              .map(
                (error: { msg?: string; loc?: string[] }) =>
                  `${String(error.loc?.at(-1) ?? "Input").replaceAll("_", " ")}: ${error.msg ?? "Invalid value"}`,
              )
              .join("; ")
          : `Request failed (${response.status}). Please try again.`,
      response.status,
    );
  }
  if (!data)
    throw new Error(
      "The service returned an unreadable response. Please try again.",
    );
  return data as T;
}

export function jsonRequest<T>(
  url: string,
  body: unknown,
  method = "POST",
  authenticated = true,
) {
  return request<T>(
    url,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    authenticated,
  );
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

export function analyzeImage(
  image: File,
  signal?: AbortSignal,
): Promise<AnprResult> {
  const form = new FormData();
  form.append("image", image);
  return request("/api/anpr", { method: "POST", body: form, signal });
}

export function simulateVehicle(): Promise<SensorStatus> {
  return request("/api/sensor/simulate", { method: "POST" });
}

export type ReviewDecision = components["schemas"]["ReviewDecision"];
export type ReviewDetail = components["schemas"]["ReviewDetail"];
export type ReviewResult = components["schemas"]["ReviewResult"];

export type EvidencePreview = components["schemas"]["EvidencePreview"];
export type RetentionPolicy = components["schemas"]["RetentionPolicy"];
