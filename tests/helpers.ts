import { NextRequest } from "next/server";
import { POST as register } from "@/app/api/auth/register/route";
import { PUT as putTrip } from "@/app/api/trips/[id]/route";

const ORIGIN = "http://localhost:3000";

interface Opts {
  method?: string;
  json?: unknown;
  body?: BodyInit;
  cookie?: string;
  origin?: string | null;
  headers?: Record<string, string>;
}

export function request(url: string, { method = "GET", json, body, cookie, origin = ORIGIN, headers = {} }: Opts = {}): NextRequest {
  const h = new Headers({ host: "localhost:3000", ...headers });
  if (origin) h.set("origin", origin);
  if (cookie) h.set("cookie", cookie);
  if (json !== undefined) h.set("content-type", "application/json");
  return new NextRequest(ORIGIN + url, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : body });
}

export const ctx = <T>(params: T) => ({ params: Promise.resolve(params) });

export const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];

export const PASSWORD = "haslo-testowe-1";

export async function newUser(name: string, extra: Record<string, unknown> = {}) {
  const res = await register(request("/api/auth/register", { method: "POST", json: { name, email: `${name.toLowerCase()}@example.com`, password: PASSWORD, ...extra } }));
  const data = (await res.json()) as { user: { id: string } };
  return { res, id: data.user?.id, cookie: cookieOf(res) };
}

const tripData = (id: string) => ({ id, title: "Test", destination: "Kraków", startDate: "2026-05-01", endDate: "2026-05-03", currency: "PLN" });

export const saveTrip = (id: string, cookie: string, patch: Record<string, unknown> = {}, baseRev?: number) =>
  putTrip(request(`/api/trips/${id}`, { method: "PUT", cookie, json: { trip: { ...tripData(id), ...patch }, baseRev } }), ctx({ id }));
