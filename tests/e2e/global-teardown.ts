import fs from "node:fs";
import path from "node:path";

export default function globalTeardown() {
  const base = path.join(process.cwd(), "prisma/theme-e2e.db");
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    try {
      fs.rmSync(`${base}${suffix}`, { force: true });
    } catch {
      // The OS may still hold the file briefly; it is ignored and removed next run.
    }
  }
}
