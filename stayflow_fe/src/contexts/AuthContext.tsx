import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError, setSessionEndHandler } from "@/services/api";
import type { User } from "@/types";

interface Auth {
  user: User | null;
  loading: boolean;
  error: string;
  can: (permission: string) => boolean;
  login: (username: string, password: string, code?: string) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
}
/** Xóa dữ liệu của phiên cũ để không nằm lại trong bộ nhớ. Dữ liệu trang công khai thì giữ, vì khách chưa đăng nhập cũng nhận 401 từ /me. */
const forget = (client: QueryClient) => client.removeQueries({ predicate: ({ queryKey: [k] }) => k !== "stay" && !String(k).startsWith("/public/") });

const Context = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(
    () => api.get<User>("/me").then(
      (u) => { setUser(u); setError(""); setLoading(false); },
      (e: unknown) => {
        setUser(null);
        setError(e instanceof ApiError && e.code !== "UNAUTHORIZED" ? e.message : "");
        setLoading(false);
      },
    ),
    [],
  );

  useEffect(() => {
    setSessionEndHandler(() => {
      setUser(null);
      forget(client);
    });
    void reload();
  }, [client, reload]);

  const value = useMemo<Auth>(
    () => ({
      user, loading, error, reload,
      can: (permission) => user?.permissions.includes(permission) ?? false,
      login: async (username, password, code = "") => {
        await api.post("/auth/login", { username, password, code });
        forget(client);
        await reload();
      },
      logout: async () => {
        await api.post("/auth/logout").catch(() => {});
        setUser(null);
        forget(client);
      },
    }),
    [user, loading, error, reload, client],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("useAuth phải nằm trong AuthProvider");
  return value;
}
