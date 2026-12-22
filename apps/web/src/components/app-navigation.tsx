import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import {
  CarFront,
  Waypoints,
  Banknote,
  BadgeCheck,
  LogOut,
  ParkingSquare,
  ScanLine,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useAuth } from "@/hooks/auth-context";
import { request } from "@/lib/api";

export function AppNavigation({ onNavigate }: { onNavigate?: () => void }) {
  const { session, clear } = useAuth();
  const logout = useMutation({
    mutationFn: () => request("/api/auth/logout", { method: "POST" }),
    onSuccess: clear,
  });
  return (
    <div className="app-navigation">
      <Link to="/" className="sidebar-identity" onClick={onNavigate}>
        <ParkingSquare aria-hidden="true" />
        <span>Smart Parking</span>
      </Link>
      <nav aria-label="Workspace navigation" className="sidebar-links">
        <Link
          to="/operations"
          className="sidebar-link"
          activeProps={{ "aria-current": "page" }}
          onClick={onNavigate}
        >
          <Waypoints aria-hidden="true" />
          Parking operations
        </Link>
        <Link
          to="/"
          className="sidebar-link"
          activeOptions={{ exact: true }}
          activeProps={{ "aria-current": "page" }}
          onClick={onNavigate}
        >
          <ScanLine aria-hidden="true" />
          Inspection
        </Link>
        <Link
          to="/vehicles"
          className="sidebar-link"
          activeProps={{ "aria-current": "page" }}
          onClick={onNavigate}
        >
          <CarFront aria-hidden="true" />
          Vehicles
        </Link>
        <Link
          to="/memberships"
          className="sidebar-link"
          activeProps={{ "aria-current": "page" }}
          onClick={onNavigate}
        >
          <BadgeCheck aria-hidden="true" />
          Memberships
        </Link>
        {session?.user.role === "admin" && (
          <Link
            to="/pricing"
            className="sidebar-link"
            activeProps={{ "aria-current": "page" }}
            onClick={onNavigate}
          >
            <Banknote aria-hidden="true" />
            Pricing
          </Link>
        )}
        {session?.user.role === "admin" && (
          <Link
            to="/users"
            className="sidebar-link"
            activeProps={{ "aria-current": "page" }}
            onClick={onNavigate}
          >
            <Users aria-hidden="true" />
            Users
          </Link>
        )}
      </nav>
      <div className="sidebar-footer">
        <div className="sidebar-user">
          <strong>{session?.user.display_name}</strong>
          <span>
            {session?.user.role === "admin" ? "Administrator" : "Operator"}
          </span>
        </div>
        <nav aria-label="Account navigation">
          <Link
            to="/account"
            className="sidebar-link"
            activeProps={{ "aria-current": "page" }}
            onClick={onNavigate}
          >
            <UserRound aria-hidden="true" />
            Account
          </Link>
        </nav>
        <Button
          variant="ghost"
          className="sidebar-signout"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          <LogOut data-icon="inline-start" />
          {logout.isPending ? "Signing out…" : "Sign out"}
        </Button>
        {logout.isError && (
          <Alert variant="destructive">
            <AlertTitle>Could not sign out</AlertTitle>
            <AlertDescription>{logout.error.message}</AlertDescription>
          </Alert>
        )}
      </div>
    </div>
  );
}
