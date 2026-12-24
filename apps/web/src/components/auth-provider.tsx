import { useCallback, useEffect, type ReactNode } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryFilters,
} from "@tanstack/react-query";
import { AuthContext } from "@/hooks/auth-context";
import { ApiError, request, setApiSession, type AuthSession } from "@/lib/api";
import { clearCashReview } from "@/lib/cash-review";
import { forgetPendingMembershipPayment } from "@/lib/pending-membership-payment";

const sessionKey = ["auth-session"];

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const clearPrivateData = useCallback(() => {
    forgetPendingMembershipPayment();
    clearCashReview();
    const privateQueries: QueryFilters = {
      predicate: (query) => query.meta?.public !== true,
    };
    void client.cancelQueries(privateQueries);
    client.removeQueries(privateQueries);
    client.getMutationCache().clear();
  }, [client]);
  const replaceSession = useCallback(
    (value: AuthSession | null) => {
      setApiSession(value?.csrf_token ?? null);
      void client.cancelQueries({ queryKey: sessionKey, exact: true });
      clearPrivateData();
      client.setQueryData(sessionKey, value);
    },
    [client, clearPrivateData],
  );
  const clear = useCallback(() => replaceSession(null), [replaceSession]);
  const session = useQuery({
    queryKey: sessionKey,
    meta: { public: true },
    queryFn: async ({ signal }) => {
      try {
        const value = await request<AuthSession>(
          "/api/auth/session",
          { signal },
          false,
        );
        const previous = client.getQueryData<AuthSession | null>(sessionKey);
        setApiSession(value.csrf_token);
        if (previous && previous.csrf_token !== value.csrf_token)
          clearPrivateData();
        return value;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setApiSession(null);
          return null;
        }
        throw error;
      }
    },
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  useEffect(() => {
    if (session.data === null) clearPrivateData();
  }, [session.data, clearPrivateData]);
  useEffect(() => {
    window.addEventListener("parking:session-lost", clear);
    return () => window.removeEventListener("parking:session-lost", clear);
  }, [clear]);
  return (
    <AuthContext.Provider
      value={{
        session: session.data ?? null,
        loading: session.isPending,
        error: session.error,
        refresh: () => {
          void session.refetch();
        },
        signedIn: replaceSession,
        clear,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
