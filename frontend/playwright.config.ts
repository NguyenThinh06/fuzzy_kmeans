import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";

const backend = path.resolve(import.meta.dirname, "../backend");
const localPython = path.resolve(import.meta.dirname, "../.venv/Scripts/python.exe");
const python = process.env.PYTHON || (existsSync(localPython) ? localPython : "python");

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  retries: 0,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:5174", trace: "retain-on-failure", viewport: { width: 1440, height: 1000 } },
  webServer: [
    { command: `"${python}" -m uvicorn app.main:app --host 127.0.0.1 --port 8001`, cwd: backend, url: "http://127.0.0.1:8001/api/health", timeout: 60_000 },
    { command: "npm run dev -- --host 127.0.0.1 --port 5174 --strictPort", url: "http://127.0.0.1:5174", env: { API_TARGET: "http://127.0.0.1:8001" }, timeout: 60_000 },
  ],
});
