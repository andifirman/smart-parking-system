import type { AuthSession } from "./api";

const key = "parking:cash-review";

// The marker can prompt a lookup, never resubmit a payment or restore a plate.
export function rememberCashReview(session: AuthSession, checkout: string) {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        user: session.user.id,
        expires: session.expires_at,
        checkout,
      }),
    );
  } catch {
    // The server still holds the reservation across reloads and staff changes.
  }
}

export function clearCashReview() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage may be disabled.
  }
}

export function pendingCashReview(session: AuthSession): string | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!value) return;
    if (
      value.user === session.user.id &&
      value.expires === session.expires_at &&
      typeof value.checkout === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value.checkout,
      )
    )
      return value.checkout;
  } catch {
    // Discard invalid markers.
  }
  clearCashReview();
}
