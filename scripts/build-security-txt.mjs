import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const WELL_KNOWN = path.join(ROOT, "public/.well-known");

fs.mkdirSync(WELL_KNOWN, { recursive: true });

const expires = new Date();
expires.setUTCFullYear(expires.getUTCFullYear() + 1);
expires.setUTCHours(0, 0, 0, 0);

const content = [
  "Contact: mailto:omar@farghaly.dev",
  `Expires: ${expires.toISOString()}`,
  "Preferred-Languages: en, ar",
  "Canonical: https://sukrify.com/.well-known/security.txt",
  "Policy: https://sukrify.com/SECURITY.md",
  "",
].join("\n");

fs.writeFileSync(path.join(WELL_KNOWN, "security.txt"), content, "utf8");
fs.copyFileSync(path.join(ROOT, "SECURITY.md"), path.join(ROOT, "public/SECURITY.md"));
console.log(`Generated .well-known/security.txt (expires ${expires.toISOString()})`);
