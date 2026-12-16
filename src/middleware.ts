/**
 * Tryb tylko lokalny: serwer odpowiada wyłącznie na adresy tego komputera.
 * Chroni przed „DNS rebinding” (obca strona podszywa się pod localhost) i przed
 * przypadkowym wystawieniem aplikacji w sieci.
 */
import { NextResponse, type NextRequest } from "next/server";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!LOCAL_HOSTS.has(host)) return new NextResponse("TripPilot działa tylko lokalnie (http://localhost).", { status: 403 });
  return NextResponse.next();
}

export const config = { matcher: "/:path*" };
