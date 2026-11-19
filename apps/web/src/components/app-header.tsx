import { Link } from "@tanstack/react-router";
import { Menu, ParkingSquare } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { AppNavigation } from "@/components/app-navigation";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export function AppHeader({
  children,
  title,
}: {
  children?: ReactNode;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    closeOnDesktop();
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [open]);
  return (
    <header className="app-bar">
      {title ? (
        <div className="workspace-location">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                className="navigation-trigger"
                aria-label="Open navigation menu"
              >
                <Menu data-icon="inline-start" />
                Menu
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="navigation-drawer">
              <SheetHeader className="sr-only">
                <SheetTitle>Navigation</SheetTitle>
                <SheetDescription>
                  Navigate between your workspace and account.
                </SheetDescription>
              </SheetHeader>
              <AppNavigation onNavigate={() => setOpen(false)} />
            </SheetContent>
          </Sheet>
          <span className="workspace-title">{title}</span>
        </div>
      ) : (
        <Link to="/" className="app-identity">
          <ParkingSquare className="size-6" aria-hidden="true" />
          <span>Smart Parking</span>
        </Link>
      )}
      {children}
    </header>
  );
}
