import { useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppNavigation } from "@/components/app-navigation";

export function AppShell({ children }: { children: ReactNode }) {
  const inspection = useLocation({
    select: (location) => location.pathname === "/",
  });
  return (
    <div className="app-shell">
      <a
        href={inspection ? "#inspection" : "#main-content"}
        className="skip-link"
      >
        {inspection ? "Skip to inspection" : "Skip to content"}
      </a>
      <aside className="app-sidebar" aria-label="Main sidebar">
        <AppNavigation />
      </aside>
      <div className="app-content">{children}</div>
    </div>
  );
}
