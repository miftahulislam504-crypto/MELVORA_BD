import { useCallback, useEffect, useState } from "react";
import { getAccessToken } from "./supabase-browser";

export interface AdminReply<T> {
  status: number;
  data: (T & { ok?: boolean; error?: { code: string; message: string }; fieldErrors?: Record<string, string> }) | null;
}

/** Call an admin API route with the signed-in person's token. Status 401 means there is no sign-in. */
export async function adminFetch<T = Record<string, unknown>>(path: string, init: { method?: "GET" | "PATCH" | "PUT" | "POST" | "DELETE"; body?: unknown } = {}): Promise<AdminReply<T>> {
  const token = await getAccessToken();
  if (!token) return { status: 401, data: null };
  const response = await fetch(path, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  return { status: response.status, data: (await response.json().catch(() => null)) as AdminReply<T>["data"] };
}

export type ResourceState<T> = { status: "loading"; data: T | null } | { status: "ready"; data: T } | { status: "error"; data: T | null; message: string };

/**
 * Load a page of admin data. The previous data stays on screen while a new request loads (changing a filter, for example).
 * Pass null to wait (for example until a value is known).
 */
export function useAdminResource<T>(path: string | null) {
  const [state, setState] = useState<ResourceState<T>>({ status: "loading", data: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    setState((s) => ({ status: "loading", data: s.data }));
    adminFetch<T>(path)
      .then(({ status, data }) => {
        if (cancelled) return;
        if (status === 200 && data?.ok) setState({ status: "ready", data: data as unknown as T });
        else setState((s) => ({ status: "error", data: s.data, message: data?.error?.message ?? "We could not load this. Please try again." }));
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ status: "error", data: s.data, message: "We could not reach the server. Please check your connection and try again." }));
      });
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { state, reload };
}
