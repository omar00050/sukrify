import fs from "node:fs";
import path from "node:path";
import { execSync, spawn } from "node:child_process";

const ROOT = process.cwd();
const PORT = 3225;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const DB_FILE = path.join(ROOT, "prisma/theme-e2e.db");

const env = {
  ...process.env,
  NODE_ENV: "production",
  PORT: String(PORT),
  DATABASE_URL: "file:./theme-e2e.db",
  AUTH_SECRET: process.env.AUTH_SECRET ?? "theme-e2e-secret-0123456789abcdef",
  ANALYTICS_SALT: process.env.ANALYTICS_SALT ?? "theme-e2e-analytics-salt-123456",
  AUTH_TRUST_HOST: "true",
  AUTH_URL: ORIGIN,
  NEXT_PUBLIC_APP_URL: ORIGIN,
  // Deterministic admin for the management/security specs. SMTP, Google, and
  // Turnstile stay unset so the specs can verify those features are hidden.
  ADMIN_EMAILS: process.env.ADMIN_EMAILS ?? "admin@e2e.test",
};

function removeDatabase() {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    try {
      fs.rmSync(`${DB_FILE}${suffix}`, { force: true });
    } catch {
      // Best-effort cleanup; Playwright may terminate the process tree.
    }
  }
}

if (
  !fs.existsSync(path.join(ROOT, ".next/BUILD_ID")) ||
  !fs.existsSync(path.join(ROOT, "dist-server/server.cjs"))
) {
  console.log("No production build found, creating one for the theme test…");
  execSync("npm run build", { cwd: ROOT, env, stdio: "inherit" });
}

removeDatabase();
execSync("npx prisma migrate deploy", { cwd: ROOT, env, stdio: "inherit" });

const server = spawn(process.execPath, ["dist-server/server.cjs"], {
  cwd: ROOT,
  env,
  stdio: ["ignore", "inherit", "inherit"],
});

function shutdown() {
  server.kill();
  setTimeout(removeDatabase, 800);
  setTimeout(() => process.exit(0), 1200);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
server.on("exit", (code) => {
  removeDatabase();
  process.exit(code ?? 0);
});
