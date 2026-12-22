import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { AuthProvider } from "@/components/auth-provider";
import { ProtectedPage } from "@/components/protected-page";
import { AccountPage, InvitationPage, LoginPage } from "@/pages/auth";
import { OperationsPage } from "@/pages/operations";
import { InspectionPage } from "@/pages/inspection";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";

// eslint-disable-next-line react-refresh/only-export-components -- Route binding belongs to this entry point.
const UsersPage = React.lazy(() =>
  import("@/pages/users").then((module) => ({ default: module.UsersPage })),
);

// eslint-disable-next-line react-refresh/only-export-components -- Route binding belongs to this entry point.
const VehiclesPage = React.lazy(() =>
  import("@/pages/vehicles").then((module) => ({
    default: module.VehiclesPage,
  })),
);

// eslint-disable-next-line react-refresh/only-export-components -- Route binding belongs to this entry point.
const PricingPage = React.lazy(() =>
  import("@/pages/pricing").then((module) => ({ default: module.PricingPage })),
);

// eslint-disable-next-line react-refresh/only-export-components -- Route binding belongs to this entry point.
const MembershipsPage = React.lazy(() =>
  import("@/pages/memberships").then((module) => ({
    default: module.MembershipsPage,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
});
const rootRoute = createRootRoute({
  component: () => (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  ),
});
const inspectionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => (
    <ProtectedPage>
      <InspectionPage />
    </ProtectedPage>
  ),
});
const router = createRouter({
  routeTree: rootRoute.addChildren([
    inspectionRoute,
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/operations",
      component: () => (
        <ProtectedPage>
          <OperationsPage />
        </ProtectedPage>
      ),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/memberships",
      component: () => (
        <ProtectedPage>
          <React.Suspense fallback={<p role="status">Loading memberships…</p>}>
            <MembershipsPage />
          </React.Suspense>
        </ProtectedPage>
      ),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/pricing",
      component: () => (
        <ProtectedPage admin>
          <React.Suspense fallback={<p role="status">Loading pricing…</p>}>
            <PricingPage />
          </React.Suspense>
        </ProtectedPage>
      ),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/vehicles",
      component: () => (
        <ProtectedPage>
          <React.Suspense fallback={<p role="status">Loading vehicles…</p>}>
            <VehiclesPage />
          </React.Suspense>
        </ProtectedPage>
      ),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/login",
      component: LoginPage,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/invite",
      component: InvitationPage,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/reset-password",
      component: () => <InvitationPage reset />,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/account",
      component: () => (
        <ProtectedPage>
          <AccountPage />
        </ProtectedPage>
      ),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/users",
      component: () => (
        <ProtectedPage admin>
          <React.Suspense
            fallback={<p role="status">Loading user management…</p>}
          >
            <UsersPage />
          </React.Suspense>
        </ProtectedPage>
      ),
    }),
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>,
);
