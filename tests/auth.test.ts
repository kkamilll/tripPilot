import { afterEach, describe, expect, it } from "vitest";
import { DELETE as deleteAccount, PATCH as patchAccount } from "@/app/api/auth/account/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { GET as aiGet, PUT as aiPut } from "@/app/api/settings/ai/route";
import { POST as invite } from "@/app/api/trips/[id]/invite/route";
import { middleware } from "@/middleware";
import { db } from "@/server/db";
import { cookieOf, ctx, newUser, PASSWORD, request, saveTrip } from "./helpers";

const signIn = (email: string, password: string) => login(request("/api/auth/login", { method: "POST", json: { email, password } }));
const whoami = async (cookie?: string) => (await me(request("/api/auth/me", { cookie }))).status;

afterEach(() => {
  delete process.env.TRIPPILOT_SIGNUP;
});

describe("konta i sesje", () => {
  it("nie zapisuje w bazie hasła ani tokenu sesji", async () => {
    const u = await newUser("Ala");
    expect(u.res.status).toBe(201);
    expect(u.res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(u.res.headers.get("set-cookie")).toMatch(/SameSite=lax/i);
    const token = u.cookie.split("=")[1];
    const dump = JSON.stringify([db().prepare("SELECT * FROM users").all(), db().prepare("SELECT * FROM sessions").all()]);
    expect(dump).not.toContain(PASSWORD);
    expect(dump).not.toContain(token);
  });

  it("wpuszcza tylko z poprawną sesją, a wylogowanie ją kończy", async () => {
    const u = await newUser("Bob");
    expect(await whoami()).toBe(401);
    expect(await whoami("tp_session=zmyslony")).toBe(401);
    expect(await whoami(u.cookie)).toBe(200);
    await logout(request("/api/auth/logout", { method: "POST", cookie: u.cookie }));
    expect(await whoami(u.cookie)).toBe(401);
  });

  it("daje tę samą odpowiedź przy złym haśle i nieistniejącym koncie", async () => {
    await newUser("Celina");
    const bad = await signIn("celina@example.com", "zle-haslo-1");
    const none = await signIn("nikt@example.com", "zle-haslo-1");
    expect([bad.status, await bad.text()]).toEqual([none.status, await none.text()]);
  });

  it("blokuje zgadywanie hasła po 10 próbach", async () => {
    await newUser("Darek");
    for (let i = 0; i < 10; i++) expect((await signIn("darek@example.com", "zle-haslo-1")).status).toBe(401);
    expect((await signIn("darek@example.com", PASSWORD)).status).toBe(429);
  });

  it("zmiana hasła wymaga starego i wylogowuje inne urządzenia", async () => {
    const u = await newUser("Ewa");
    const other = cookieOf(await signIn("ewa@example.com", PASSWORD));
    const change = (currentPassword: string) => patchAccount(request("/api/auth/account", { method: "PATCH", cookie: u.cookie, json: { currentPassword, newPassword: "nowe-haslo-22" } }));
    expect((await change("zle-haslo-1")).status).toBe(403);
    expect((await change(PASSWORD)).status).toBe(200);
    expect(await whoami(u.cookie)).toBe(200);
    expect(await whoami(other)).toBe(401);
  });

  it("usunięcie konta wymaga hasła", async () => {
    const u = await newUser("Filip");
    const del = (password: string) => deleteAccount(request("/api/auth/account", { method: "DELETE", cookie: u.cookie, json: { password } }));
    expect((await del("zle-haslo-1")).status).toBe(403);
    expect((await del(PASSWORD)).status).toBe(200);
    expect(await whoami(u.cookie)).toBe(401);
  });

  it("TRIPPILOT_SIGNUP=invite zakłada konto tylko z zaproszeniem", async () => {
    const owner = await newUser("Gosia");
    await saveTrip("trip_signup", owner.cookie);
    const token = ((await (await invite(request("/api/trips/trip_signup/invite", { method: "POST", cookie: owner.cookie }), ctx({ id: "trip_signup" }))).json()) as { invite: string }).invite;
    process.env.TRIPPILOT_SIGNUP = "invite";
    expect((await newUser("Hania")).res.status).toBe(403);
    expect((await newUser("Hania", { invite: "nieprawidlowy-kod-123" })).res.status).toBe(403);
    expect((await newUser("Hania", { invite: token })).res.status).toBe(201);
  });
});

describe("ochrona żądań", () => {
  it("odrzuca zapis z obcej strony i bez nagłówka Origin", async () => {
    const json = { email: "a@example.com", password: PASSWORD };
    for (const origin of ["https://zla-strona.example", null])
      expect((await login(request("/api/auth/login", { method: "POST", json, origin }))).status).toBe(403);
  });

  it("odpowiada tylko pod dozwolonym adresem", () => {
    expect(middleware(request("/", { headers: { host: "zla-strona.example" } })).status).toBe(403);
    expect(middleware(request("/", { headers: { host: "localhost:3000" } })).status).toBe(200);
  });

  it("klucz AI zmienia tylko administrator i nikt go nie odczyta", async () => {
    await newUser("Jan"); // gdy test działa sam, to Jan jest pierwszym kontem, czyli administratorem
    const user = await newUser("Irena");
    expect((await aiPut(request("/api/settings/ai", { method: "PUT", cookie: user.cookie, json: { key: "x".repeat(39) } }))).status).toBe(403);
    db().prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('gemini_key', 'tajny-klucz-testowy-1234')").run();
    const text = await (await aiGet(request("/api/settings/ai", { cookie: user.cookie }))).text();
    expect(JSON.parse(text)).toMatchObject({ configured: true, canEdit: false });
    expect(text).not.toContain("tajny-klucz");
  });
});
