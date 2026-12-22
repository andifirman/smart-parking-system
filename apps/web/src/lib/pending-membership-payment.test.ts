import { afterEach, expect, it, vi } from "vitest";
import { authSession, membershipEnrollment } from "@/test/fixtures";
import {
  pendingMembershipPayment,
  rememberMembershipPayment,
} from "./pending-membership-payment";

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it("retains the exact retry intent across reloads and refuses another session's data", () => {
  const intent = {
    operation: "enrollment" as const,
    body: membershipEnrollment,
  };
  rememberMembershipPayment(authSession, intent);
  expect(pendingMembershipPayment(authSession)).toEqual(intent);
  expect(
    pendingMembershipPayment({
      ...authSession,
      expires_at: "2100-01-01T00:00:00Z",
    }),
  ).toBeNull();
  expect(pendingMembershipPayment(authSession)).toBeNull();
});

it("discards corrupt or malformed retained payment data", () => {
  for (const value of [
    "not json",
    JSON.stringify({
      session: `${authSession.user.id}:${authSession.expires_at}`,
      payment: {
        operation: "renewal",
        body: {
          request_id: membershipEnrollment.request_id,
          payment_confirmed: true,
        },
        membership_id: "../api/auth/logout",
      },
    }),
  ]) {
    sessionStorage.setItem("parking:membership-payment", value);
    expect(pendingMembershipPayment(authSession)).toBeNull();
    expect(sessionStorage.getItem("parking:membership-payment")).toBeNull();
  }
});

it("refuses to submit when the browser cannot retain a retry reference", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Storage disabled");
  });
  expect(() =>
    rememberMembershipPayment(authSession, {
      operation: "enrollment",
      body: membershipEnrollment,
    }),
  ).toThrow("Enable site storage");
});
