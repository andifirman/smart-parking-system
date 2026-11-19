import { createContext, useContext } from "react";
import type { AuthSession } from "@/lib/api";

export const AuthContext = createContext<{
  session: AuthSession | null;
  loading: boolean;
  error: Error | null;
  refresh: () => void;
  signedIn: (session: AuthSession) => void;
  clear: () => void;
} | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("Authentication provider is missing.");
  return value;
}
