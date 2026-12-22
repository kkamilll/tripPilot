import fs from "node:fs";
import type { NextRequest } from "next/server";
import { fail, requireUser } from "@/server/guard";
import { photoFile } from "@/server/photos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Zdjęcie z dziennika — tylko dla osób z dostępem do podróży. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  const auth = requireUser(req);
  if ("error" in auth) return auth.error;
  const { name } = await ctx.params;
  const photo = photoFile(name, auth.user.id);
  if (!photo) return fail(404, "Nie ma takiego zdjęcia");
  return new Response(new Uint8Array(fs.readFileSync(photo.file)), {
    headers: {
      "Content-Type": photo.type,
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
