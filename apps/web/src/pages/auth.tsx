import { useEffect, useState } from "react";
import { Link, Navigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AppHeader } from "@/components/app-header";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useAuth } from "@/hooks/auth-context";
import {
  jsonRequest,
  request,
  type AuthSession,
  type InvitationPreview,
  type ResetPreview,
} from "@/lib/api";

export function LoginPage() {
  const auth = useAuth();
  const login = useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      jsonRequest<AuthSession>("/api/auth/login", body, "POST", false),
    onSuccess: auth.signedIn,
  });
  if (auth.session) return <Navigate to="/" replace />;
  return (
    <>
      <AppHeader />
      <main className="auth-page">
        <p className="section-eyebrow">Operator access</p>
        <h1>Sign in</h1>
        <p className="page-intro">
          Use the account created from your invitation.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            login.mutate({
              email: String(data.get("email")),
              password: String(data.get("password")),
            });
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="login-email">Email</FieldLabel>
              <Input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                required
                maxLength={254}
              />
            </Field>
            <PasswordField current />
            {login.isError && (
              <Alert variant="destructive">
                <AlertTitle>Could not sign in</AlertTitle>
                <AlertDescription>{login.error.message}</AlertDescription>
              </Alert>
            )}
            <Button disabled={login.isPending || auth.loading}>
              {login.isPending ? "Signing in…" : "Sign in"}
            </Button>
          </FieldGroup>
        </form>
        <p className="auth-footnote">
          Access is invitation only. For a new account or a forgotten password,
          ask your admin for a link.
        </p>
      </main>
    </>
  );
}

export function InvitationPage({ reset = false }: { reset?: boolean }) {
  // Read once before clearing the fragment; StrictMode remounts retain this component state.
  const [token] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "",
  );
  useEffect(() => {
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
  }, []);
  const preview = useQuery({
    queryKey: [reset ? "reset-preview" : "invitation-preview"],
    meta: { public: true },
    queryFn: ({ signal }) => {
      // The token stays in the request body, outside URLs and query-cache keys.
      return fetchPreview(reset, token, signal);
    },
    enabled: Boolean(token),
    retry: false,
    gcTime: 0,
  });
  const submit = useMutation({
    mutationFn: (body: { password: string; display_name?: string }) =>
      jsonRequest<{ detail: string }>(
        reset ? "/api/auth/reset-password" : "/api/auth/accept-invitation",
        { ...body, token },
        "POST",
        false,
      ),
  });
  return (
    <>
      <AppHeader />
      <main className="auth-page">
        <p className="section-eyebrow">
          {reset ? "Account recovery" : "Invitation only"}
        </p>
        <h1>{reset ? "Reset your password" : "Join Smart Parking"}</h1>
        {submit.isSuccess ? (
          <div className="auth-complete">
            <p role="status">{submit.data.detail}</p>
            <Link to="/login" className="text-link">
              Continue to sign in
            </Link>
          </div>
        ) : !token ? (
          <Alert variant="destructive">
            <AlertTitle>Link unavailable</AlertTitle>
            <AlertDescription>
              Open the complete link shared by your admin. If you refreshed this
              page, reopen the original link.
            </AlertDescription>
          </Alert>
        ) : preview.isPending ? (
          <p role="status">Checking your link…</p>
        ) : preview.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Link unavailable</AlertTitle>
            <AlertDescription>{preview.error.message}</AlertDescription>
          </Alert>
        ) : (
          <>
            <p className="page-intro">
              {reset ? "Set a new password for" : "Create your account for"}{" "}
              <strong>{preview.data.email}</strong>.
            </p>
            {!reset && "role" in preview.data && (
              <p className="auth-footnote">Role: {preview.data.role}</p>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                submit.mutate({
                  password: String(data.get("password")),
                  ...(!reset
                    ? { display_name: String(data.get("display_name")) }
                    : {}),
                });
              }}
            >
              <FieldGroup>
                {!reset && (
                  <Field>
                    <FieldLabel htmlFor="display-name">Display name</FieldLabel>
                    <Input
                      id="display-name"
                      name="display_name"
                      autoComplete="name"
                      required
                      maxLength={100}
                    />
                  </Field>
                )}
                <input
                  type="text"
                  autoComplete="username"
                  value={preview.data.email}
                  readOnly
                  hidden
                />
                <PasswordField label="New password" />
                {submit.isError && (
                  <Alert variant="destructive">
                    <AlertTitle>Could not save</AlertTitle>
                    <AlertDescription>{submit.error.message}</AlertDescription>
                  </Alert>
                )}
                <Button disabled={submit.isPending}>
                  {submit.isPending
                    ? "Saving…"
                    : reset
                      ? "Reset password"
                      : "Create account"}
                </Button>
              </FieldGroup>
            </form>
          </>
        )}
      </main>
    </>
  );
}

async function fetchPreview(
  reset: boolean,
  token: string,
  signal: AbortSignal,
) {
  return request<InvitationPreview | ResetPreview>(
    reset ? "/api/auth/reset-preview" : "/api/auth/invitation-preview",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      signal,
    },
    false,
  );
}

export function AccountPage() {
  const auth = useAuth();
  const change = useMutation({
    mutationFn: (body: { current_password: string; password: string }) =>
      jsonRequest("/api/auth/password", body),
    onSuccess: auth.clear,
  });
  return (
    <>
      <AppHeader title="Account" />
      <main id="main-content" tabIndex={-1} className="settings-page">
        <h1>Your account</h1>
        <dl className="account-details">
          <div>
            <dt>Name</dt>
            <dd>{auth.session?.user.display_name}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{auth.session?.user.email}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{auth.session?.user.role}</dd>
          </div>
        </dl>
        <section className="account-password">
          <h2>Change password</h2>
          <p className="page-intro">
            Changing your password signs you out on all devices.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              change.mutate({
                current_password: String(data.get("current_password")),
                password: String(data.get("password")),
              });
            }}
          >
            <FieldGroup>
              <PasswordField
                label="Current password"
                name="current_password"
                current
              />
              <PasswordField label="New password" />
              {change.isError && (
                <Alert variant="destructive">
                  <AlertTitle>Password unchanged</AlertTitle>
                  <AlertDescription>{change.error.message}</AlertDescription>
                </Alert>
              )}
              <Button disabled={change.isPending}>
                {change.isPending ? "Saving…" : "Change password"}
              </Button>
            </FieldGroup>
          </form>
        </section>
      </main>
    </>
  );
}
