/** Każdy plik testów dostaje własną, pustą bazę w katalogu tymczasowym (nigdy data/). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trippilot-test-"));
process.env.TRIPPILOT_DB = path.join(dir, "test.db");
delete process.env.GEMINI_API_KEY;
delete process.env.TRIPPILOT_SIGNUP;

afterAll(() => {
  const g = globalThis as unknown as { __tripDb?: { close(): void } };
  g.__tripDb?.close();
  g.__tripDb = undefined;
  fs.rmSync(dir, { recursive: true, force: true });
});
