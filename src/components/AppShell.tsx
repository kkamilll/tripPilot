"use client";

/** Wspólna rama stron po zalogowaniu: górny pasek z nawigacją; bez sesji pokazuje logowanie. */
import { BookHeart, Compass, Loader2, LogOut, Map, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { createContext, useContext } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { Button, cx } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import type { User } from "@/types/trip";

const UserContext = createContext<{ user: User; setUser: (u: User) => void } | null>(null);

export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser poza AppShell");
  return ctx;
}

const NAV = [
  { href: "/", label: "Podróże", icon: Map, match: (p: string) => p === "/" || p.startsWith("/trips") },
  { href: "/diary", label: "Pamiętnik", icon: BookHeart, match: (p: string) => p.startsWith("/diary") },
  { href: "/settings", label: "Ustawienia", icon: Settings, match: (p: string) => p.startsWith("/settings") },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { state, signedIn, logout, check } = useSession();
  const path = usePathname();

  if (state.status === "loading")
    return (
      <div className="grid min-h-dvh place-items-center text-muted">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  if (state.status === "error")
    return (
      <div className="grid min-h-dvh place-items-center px-4 text-center">
        <div>
          <p className="font-display text-lg font-semibold">Nie można połączyć się z serwerem</p>
          <Button className="mt-4" onClick={() => void check()}>Spróbuj ponownie</Button>
        </div>
      </div>
    );
  if (state.status === "anon") return <AuthScreen onAuth={signedIn} />;

  return (
    <UserContext.Provider value={{ user: state.user, setUser: signedIn }}>
      <header className="sticky top-0 z-[500] border-b border-line bg-panel/90 backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
          <Link href="/" className="mr-2 flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-brand text-on-brand"><Compass className="size-4" /></span>
            <span className="hidden font-display text-lg font-semibold sm:inline">TripPilot</span>
          </Link>
          <nav className="flex flex-1 items-center gap-1">
            {NAV.map(({ href, label, icon: Icon, match }) => (
              <Link
                key={href}
                href={href}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                  match(path) ? "bg-chip text-ink" : "text-muted hover:text-ink"
                )}
              >
                <Icon className="size-4" />
                <span className={href === "/settings" ? "hidden sm:inline" : ""}>{label}</span>
              </Link>
            ))}
          </nav>
          <span className="hidden text-sm text-muted md:inline">{state.user.name}</span>
          <button type="button" onClick={() => void logout()} title="Wyloguj" aria-label="Wyloguj" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-chip hover:text-ink">
            <LogOut className="size-4" />
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 print:max-w-none print:p-0">{children}</main>
    </UserContext.Provider>
  );
}
