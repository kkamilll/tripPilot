/**
 * Buduje wersję demo do katalogu out/ (statyczne pliki dla GitHub Pages).
 * DEMO_BASE_PATH: podkatalog strony, domyślnie /tripPilot (pusty = katalog główny).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const env = { ...process.env, TRIPPILOT_DEMO: "1", NEXT_PUBLIC_DEMO: "1", NEXT_PUBLIC_BASE_PATH: process.env.DEMO_BASE_PATH ?? "/tripPilot" };
const { status } = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit", env });
if (status !== 0) process.exit(status ?? 1);

fs.cpSync("src/demo/photos", "out/demo", { recursive: true });
fs.writeFileSync("out/.nojekyll", "");
