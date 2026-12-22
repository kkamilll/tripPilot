/**
 * Dozwolone adresy serwera. Domyślnie tylko ten komputer (localhost), co chroni przed
 * „DNS rebinding” (obca strona podszywa się pod localhost) i przypadkowym wystawieniem aplikacji.
 *
 * Żeby znajomi mogli się logować i dołączać do podróży, dopisz adresy, pod którymi
 * aplikacja ma być dostępna, w zmiennej TRIPPILOT_HOSTS (oddzielone przecinkami), np.
 *   TRIPPILOT_HOSTS=192.168.1.20,trip.example.com
 * i uruchom serwer na wszystkich interfejsach: npm run start:public
 */
import { NextResponse, type NextRequest } from "next/server";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const ALLOWED = new Set([
  ...LOCAL_HOSTS,
  ...(process.env.TRIPPILOT_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
]);

export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!ALLOWED.has(host)) return new NextResponse("Ten adres nie jest dozwolony. Dodaj go do TRIPPILOT_HOSTS.", { status: 403 });
  return NextResponse.next();
}

export const config = { matcher: "/:path*" };
