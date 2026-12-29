import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { DELETE as deleteEntry, PUT as putEntry } from "@/app/api/diary/[id]/route";
import { POST as upload } from "@/app/api/diary/photos/route";
import { GET as listDiary, POST as postEntry } from "@/app/api/diary/route";
import { GET as invitePreview, POST as join } from "@/app/api/invite/[token]/route";
import { GET as photo } from "@/app/api/photos/[name]/route";
import { POST as createInvite } from "@/app/api/trips/[id]/invite/route";
import { DELETE as removeMember } from "@/app/api/trips/[id]/members/[userId]/route";
import { DELETE as deleteTrip, GET as getTrip } from "@/app/api/trips/[id]/route";
import { UPLOAD_DIR } from "@/server/db";
import { ctx, newUser, request, saveTrip } from "./helpers";

type User = Awaited<ReturnType<typeof newUser>>;
let owner: User, friend: User, stranger: User;

beforeAll(async () => {
  [owner, friend, stranger] = [await newUser("Owner"), await newUser("Friend"), await newUser("Stranger")];
});

const read = (id: string, u: User) => getTrip(request(`/api/trips/${id}`, { cookie: u.cookie }), ctx({ id }));
const remove = (id: string, u: User) => deleteTrip(request(`/api/trips/${id}`, { method: "DELETE", cookie: u.cookie }), ctx({ id }));
const makeInvite = (id: string, u: User) => createInvite(request(`/api/trips/${id}/invite`, { method: "POST", cookie: u.cookie }), ctx({ id }));
const accept = (token: string, u: User) => join(request(`/api/invite/${token}`, { method: "POST", cookie: u.cookie }), ctx({ token }));
const tokenOf = async (res: Response) => ((await res.json()) as { invite: string }).invite;

describe("podróże", () => {
  it("obca osoba nie odczyta, nie zmieni i nie usunie podróży", async () => {
    expect((await saveTrip("trip_a", owner.cookie)).status).toBe(200);
    expect((await read("trip_a", stranger)).status).toBe(404);
    expect((await saveTrip("trip_a", stranger.cookie, { title: "Przejęta" })).status).toBe(403);
    await remove("trip_a", stranger);
    expect(await (await read("trip_a", owner)).json()).toMatchObject({ trip: { title: "Test" } });
  });

  it("współtwórca edytuje, ale nie zaprasza i nie usuwa podróży", async () => {
    await saveTrip("trip_b", owner.cookie);
    const token = await tokenOf(await makeInvite("trip_b", owner));
    expect((await accept(token, friend)).status).toBe(200);
    expect((await saveTrip("trip_b", friend.cookie, { title: "Razem" })).status).toBe(200);
    expect((await makeInvite("trip_b", friend)).status).toBe(403);
    expect((await (await read("trip_b", friend)).json()).meta.invite).toBeNull();
    await remove("trip_b", friend);
    expect((await read("trip_b", friend)).status).toBe(404);
    expect((await read("trip_b", owner)).status).toBe(200);
  });

  it("usunięta osoba nie wróci starym linkiem", async () => {
    await saveTrip("trip_c", owner.cookie);
    const token = await tokenOf(await makeInvite("trip_c", owner));
    await accept(token, friend);
    await removeMember(request("/x", { method: "DELETE", cookie: owner.cookie }), ctx({ id: "trip_c", userId: friend.id }));
    expect((await read("trip_c", friend)).status).toBe(404);
    expect((await accept(token, friend)).status).toBe(404);
  });

  it("podgląd zaproszenia nie zdradza planu ani notatek", async () => {
    await saveTrip("trip_d", owner.cookie, { notes: "sekretny adres" });
    const token = await tokenOf(await makeInvite("trip_d", owner));
    const text = await (await invitePreview(request(`/api/invite/${token}`), ctx({ token }))).text();
    expect(text).toContain("Kraków");
    expect(text).not.toContain("sekretny");
  });

  it("równoczesna edycja kończy się konfliktem zamiast nadpisania", async () => {
    await saveTrip("trip_e", owner.cookie);
    expect((await saveTrip("trip_e", owner.cookie, { title: "Pierwsza" }, 1)).status).toBe(200);
    const late = await saveTrip("trip_e", owner.cookie, { title: "Spóźniona" }, 1);
    expect(late.status).toBe(409);
    expect(await late.json()).toMatchObject({ current: { trip: { title: "Pierwsza" }, meta: { rev: 2 } } });
  });
});

describe("pamiętnik i zdjęcia", () => {
  const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(20).fill(0)]);
  const send = (bytes: Uint8Array<ArrayBuffer>, u: User) => {
    const body = new FormData();
    body.append("file", new Blob([bytes], { type: "image/jpeg" }), "../../evil.jpg");
    return upload(request("/api/diary/photos", { method: "POST", cookie: u.cookie, body }));
  };
  const show = (name: string, u: User) => photo(request(`/api/photos/${name}`, { cookie: u.cookie }), ctx({ name }));

  it("zdjęcie widzi tylko autor, a usunięcie wpisu kasuje plik", async () => {
    const res = await send(JPG, owner);
    expect(res.status).toBe(200);
    const { name } = (await res.json()) as { name: string };
    expect(name).toMatch(/^[a-f0-9]{32}\.jpg$/);
    expect((await show(name, owner)).status).toBe(200);
    expect((await show(name, stranger)).status).toBe(404);

    // Obca osoba nie przypnie cudzego zdjęcia do swojego wpisu.
    const stolen = await postEntry(request("/api/diary", { method: "POST", cookie: stranger.cookie, json: { date: "2026-05-01", title: "x", photos: [name] } }));
    expect((await stolen.json()).entry.photos).toEqual([]);

    const { entry } = await (await postEntry(request("/api/diary", { method: "POST", cookie: owner.cookie, json: { date: "2026-05-01", title: "Mój", photos: [name] } }))).json();
    const id = entry.id as string;
    expect((await putEntry(request("/x", { method: "PUT", cookie: stranger.cookie, json: { title: "zmiana" } }), ctx({ id }))).status).toBe(404);
    expect((await deleteEntry(request("/x", { method: "DELETE", cookie: stranger.cookie }), ctx({ id }))).status).toBe(404);
    expect(await (await listDiary(request("/api/diary", { cookie: stranger.cookie }))).text()).not.toContain("Mój");

    expect((await deleteEntry(request("/x", { method: "DELETE", cookie: owner.cookie }), ctx({ id }))).status).toBe(200);
    await expect.poll(() => fs.existsSync(path.join(UPLOAD_DIR, name))).toBe(false);
  });

  it("odrzuca plik, który tylko udaje zdjęcie, i nazwy ze ścieżką", async () => {
    expect((await send(new TextEncoder().encode("<script>alert(1)</script>"), owner)).status).toBe(415);
    expect((await show("../trippilot.db", owner)).status).toBe(404);
  });
});
