import React from "react";
import { safeUrl } from "@/lib/validate";

/**
 * Bezpieczny mini-renderer: **pogrubienie**, *kursywa*, wypunktowania „• ” / „- ” i linki http(s).
 * Nie używa dangerouslySetInnerHTML — każdy fragment to zwykły tekst React.
 */
const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

function linkLabel(href: string): string {
  try {
    const u = new URL(href);
    if (u.hostname.includes("google.") && u.pathname.includes("/maps")) return "Mapy Google ↗";
    if (u.hostname.endsWith("wikipedia.org")) return "Wikipedia ↗";
    return `${u.hostname.replace(/^www\./, "")} ↗`;
  } catch {
    return href;
  }
}

function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  text.split(URL_RE).forEach((part, i) => {
    if (i % 2 === 1) {
      const href = safeUrl(part);
      out.push(
        href ? (
          <a key={`${key}-l${i}`} href={href} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-brand-ink underline decoration-brand/30 underline-offset-2 hover:decoration-brand">
            {linkLabel(href)}
          </a>
        ) : (
          part
        )
      );
      return;
    }
    part.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).forEach((seg, j) => {
      if (!seg) return;
      const k = `${key}-${i}-${j}`;
      if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) out.push(<strong key={k} className="font-semibold text-ink">{seg.slice(2, -2)}</strong>);
      else if (seg.startsWith("*") && seg.endsWith("*") && seg.length > 2) out.push(<em key={k} className="text-muted">{seg.slice(1, -1)}</em>);
      else out.push(seg);
    });
  });
  return out;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className={className}>
      {blocks.map((block, b) => {
        const lines = block.split("\n");
        const bullets = lines.every((l) => /^\s*([•\-*]|\d+\.)\s+/.test(l) || !l.trim());
        if (bullets) {
          return (
            <ul key={b} className="my-1.5 space-y-1">
              {lines.filter((l) => l.trim()).map((l, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-[0.55em] size-1 shrink-0 rounded-full bg-current opacity-50" />
                  <span className="min-w-0">{inline(l.replace(/^\s*([•\-*]|\d+\.)\s+/, ""), `${b}-${i}`)}</span>
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={b} className="my-1.5 first:mt-0 last:mb-0">
            {lines.map((l, i) => (
              <React.Fragment key={i}>
                {i > 0 && <br />}
                {inline(l, `${b}-${i}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
