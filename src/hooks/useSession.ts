"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "@/types/trip";

type SessionState = { status: "loading" } | { status: "anon" } | { status: "error" } | { status: "user"; user: User };

/** Kto jest zalogowany (sesja w ciasteczku HttpOnly, sprawdzana przez /api/auth/me). */
export function useSession() {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  const check = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) return setState({ status: "anon" });
      if (!res.ok) return setState({ status: "error" });
      const data = (await res.json()) as { user: User };
      setState({ status: "user", user: data.user });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void check();
    // Serwer odpowiedział 401 (sesja wygasła albo wylogowano na innym urządzeniu).
    const onOut = () => setState({ status: "anon" });
    window.addEventListener("tp:signed-out", onOut);
    return () => window.removeEventListener("tp:signed-out", onOut);
  }, [check]);

  const signedIn = useCallback((user: User) => setState({ status: "user", user }), []);
  const signedOut = useCallback(() => setState({ status: "anon" }), []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", cache: "no-store" }).catch(() => {});
    setState({ status: "anon" });
  }, []);

  return { state, check, signedIn, signedOut, logout };
}
