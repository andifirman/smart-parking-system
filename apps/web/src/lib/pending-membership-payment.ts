import type {
  AuthSession,
  MembershipEnrollment,
  MembershipRenewal,
} from "./api";

export type PendingMembershipPayment =
  | { operation: "enrollment"; body: MembershipEnrollment }
  | { operation: "renewal"; membership_id: string; body: MembershipRenewal };

const storageKey = "parking:membership-payment";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sessionKey = (session: AuthSession) =>
  `${session.user.id}:${session.expires_at}`;

export function forgetPendingMembershipPayment() {
  try {
    sessionStorage.removeItem(storageKey);
  } catch {
    /* Storage may be disabled. */
  }
}

export function rememberMembershipPayment(
  session: AuthSession,
  payment: PendingMembershipPayment,
) {
  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({ session: sessionKey(session), payment }),
    );
  } catch {
    throw new Error(
      "This browser cannot retain the payment reference. Enable site storage before recording payment.",
    );
  }
}

export function pendingMembershipPayment(
  session: AuthSession,
): PendingMembershipPayment | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (!value) return null;
    const payment = value.payment;
    if (
      value.session !== sessionKey(session) ||
      !payment?.body ||
      typeof payment.body.request_id !== "string" ||
      !uuid.test(payment.body.request_id) ||
      payment.body.payment_confirmed !== true ||
      !["enrollment", "renewal"].includes(payment.operation) ||
      (payment.operation === "renewal" &&
        (typeof payment.membership_id !== "string" ||
          !uuid.test(payment.membership_id))) ||
      (payment.operation === "enrollment" &&
        typeof payment.body.plate !== "string")
    ) {
      forgetPendingMembershipPayment();
      return null;
    }
    return payment as PendingMembershipPayment;
  } catch {
    forgetPendingMembershipPayment();
    return null;
  }
}
