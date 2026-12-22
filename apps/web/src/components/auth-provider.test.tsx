import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthProvider } from "./auth-provider";
import { useAuth } from "@/hooks/auth-context";
import { request, setApiSession } from "@/lib/api";
import { authSession, membershipEnrollment } from "@/test/fixtures";
import {
  pendingMembershipPayment,
  rememberMembershipPayment,
} from "@/lib/pending-membership-payment";

const fetchMock = vi.fn();
beforeEach(() => {
  setApiSession(null);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  setApiSession(null);
  vi.unstubAllGlobals();
});

function Probe() {
  const auth = useAuth();
  return (
    <>
      <p>
        {auth.loading
          ? "Checking"
          : (auth.session?.user.display_name ?? "Signed out")}
      </p>
      <button onClick={() => auth.signedIn(authSession)}>
        Establish session
      </button>
      <button onClick={auth.clear}>Clear session</button>
    </>
  );
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return client;
}

it("updates the observed session on sign-in and sign-out and removes private caches", async () => {
  fetchMock.mockResolvedValue(
    Response.json({ detail: "Sign in" }, { status: 401 }),
  );
  const client = setup();
  await screen.findByText("Signed out");
  fireEvent.click(screen.getByText("Establish session"));
  await screen.findByText("Test Admin");
  client.setQueryData(["health"], { private: "model details" });
  client.setQueryData(["users"], [authSession.user]);
  rememberMembershipPayment(authSession, {
    operation: "enrollment",
    body: membershipEnrollment,
  });
  fireEvent.click(screen.getByText("Clear session"));
  await screen.findByText("Signed out");
  expect(client.getQueryData(["health"])).toBeUndefined();
  expect(client.getQueryData(["users"])).toBeUndefined();
  expect(pendingMembershipPayment(authSession)).toBeNull();
});

it("session loss cancels requests and rejects late responses from the previous user", async () => {
  fetchMock.mockResolvedValueOnce(Response.json(authSession));
  const client = setup();
  await screen.findByText("Test Admin");
  let finish!: (response: Response) => void;
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  const pending = request("/api/anpr", { method: "POST" }).catch(
    (error) => error,
  );
  const signal = fetchMock.mock.lastCall![1].signal as AbortSignal;
  client.setQueryData(["recognition"], { plate: "private" });
  act(() => {
    window.dispatchEvent(new Event("parking:session-lost"));
  });
  await screen.findByText("Signed out");
  expect(signal.aborted).toBe(true);
  finish(Response.json({ plate: "private" }));
  expect(await pending).toMatchObject({ name: "AbortError" });
  expect(client.getQueryData(["recognition"])).toBeUndefined();
});

it("does not let a late session lookup restore a signed-out account", async () => {
  fetchMock.mockResolvedValueOnce(Response.json(authSession));
  const client = setup();
  await screen.findByText("Test Admin");
  let finish!: (response: Response) => void;
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  const refreshing = client.refetchQueries({ queryKey: ["auth-session"] });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByText("Clear session"));
  finish(Response.json(authSession));
  await act(() => refreshing);
  await screen.findByText("Signed out");
  expect(client.getQueryData(["auth-session"])).toBeNull();
});

it("adds the CSRF token to mutations and emits session loss for protected 401s", async () => {
  setApiSession(authSession.csrf_token);
  const listener = vi.fn();
  window.addEventListener("parking:session-lost", listener);
  fetchMock.mockResolvedValue(
    Response.json({ detail: "Expired" }, { status: 401 }),
  );
  await expect(
    request("/api/sensor/simulate", { method: "POST" }),
  ).rejects.toThrow("Expired");
  expect(
    new Headers(fetchMock.mock.lastCall![1].headers).get("X-CSRF-Token"),
  ).toBe(authSession.csrf_token);
  expect(listener).toHaveBeenCalledTimes(1);
  window.removeEventListener("parking:session-lost", listener);
});

it("clears the previous account's data when another tab changes the cookie session", async () => {
  fetchMock.mockResolvedValueOnce(Response.json(authSession));
  const client = setup();
  await screen.findByText("Test Admin");
  client.setQueryData(["users"], [authSession.user]);
  client.setQueryData(["recognition"], { plate: "private" });
  fetchMock.mockResolvedValueOnce(
    Response.json({
      ...authSession,
      csrf_token: "another-csrf-token",
      user: {
        ...authSession.user,
        id: "another-user",
        display_name: "Another Operator",
        role: "operator",
      },
    }),
  );
  await act(() => client.refetchQueries({ queryKey: ["auth-session"] }));
  await screen.findByText("Another Operator");
  expect(client.getQueryData(["users"])).toBeUndefined();
  expect(client.getQueryData(["recognition"])).toBeUndefined();
});

it("keeps an in-flight public invitation preview when the session check returns signed out", async () => {
  let finishSession!: (value: Response) => void;
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finishSession = resolve;
    }),
  );
  const client = setup();
  let finishPreview!: (value: { email: string }) => void;
  const preview = client.fetchQuery({
    queryKey: ["invitation-preview"],
    meta: { public: true },
    queryFn: () =>
      new Promise<{ email: string }>((resolve) => {
        finishPreview = resolve;
      }),
  });
  await act(async () => {
    finishSession(Response.json({ detail: "Sign in" }, { status: 401 }));
  });
  await screen.findByText("Signed out");
  fireEvent.click(screen.getByText("Establish session"));
  await screen.findByText("Test Admin");
  fireEvent.click(screen.getByText("Clear session"));
  await screen.findByText("Signed out");
  await act(async () => {
    finishPreview({ email: "invited@example.com" });
    await preview;
  });
  expect(client.getQueryData(["invitation-preview"])).toEqual({
    email: "invited@example.com",
  });
});

it("allows public link requests to finish while the initial signed-in session loads", async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  const preview = request(
    "/api/auth/invitation-preview",
    { method: "POST" },
    false,
  );
  setApiSession(authSession.csrf_token);
  finish(Response.json({ email: "invited@example.com" }));
  await expect(preview).resolves.toEqual({ email: "invited@example.com" });
});
