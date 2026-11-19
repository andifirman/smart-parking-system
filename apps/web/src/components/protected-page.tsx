import { Navigate } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import { useAuth } from "@/hooks/auth-context";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";

export function ProtectedPage({
  children,
  admin = false,
}: {
  children: ReactNode;
  admin?: boolean;
}) {
  const auth = useAuth();
  if (auth.loading)
    return (
      <main className="auth-page" role="status">
        Checking your session…
      </main>
    );
  if (auth.error)
    return (
      <main className="auth-page">
        <h1>Account service unavailable</h1>
        <p role="alert">{auth.error.message}</p>
        <Button onClick={auth.refresh}>Try again</Button>
      </main>
    );
  if (!auth.session) return <Navigate to="/login" replace />;
  if (admin && auth.session.user.role !== "admin")
    return <Navigate to="/" replace />;
  return (
    <Fragment key={`${auth.session.user.id}:${auth.session.expires_at}`}>
      <AppShell>{children}</AppShell>
    </Fragment>
  );
}
