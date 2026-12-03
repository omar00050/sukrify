import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { decodeMeterImage } from "@/lib/ocr/server-decoder";

function normValue(v: number | string | null) {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.replace(/^0+(?=\d)/, "");
}
function normDate(v: string | null) {
  const m = String(v ?? "").match(/(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
}
function normTime(v: string | null) {
  const m = String(v ?? "").match(/(\d{1,2})\s*:\s*(\d{2})/);
  return m ? `${Number(m[1])}:${m[2]}` : "";
}

async function prepare(file: string, mode: "crop" | "full") {
  let pipeline = sharp(file).rotate();
  if (mode === "crop") {
    const meta = await sharp(file).rotate().metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    const rect = {
      left: Math.round(width * 0.1),
      top: Math.round(height * 0.2),
      width: Math.round(width * 0.8),
      height: Math.round(height * 0.42),
    };
    pipeline = pipeline
      .extract(rect)
      .resize({ width: 900, withoutEnlargement: true });
  } else {
    pipeline = pipeline.resize({ width: 1280, withoutEnlargement: true });
  }
  return pipeline.jpeg({ quality: 82 }).toBuffer();
}

interface Row {
  value: number | null;
  date: string | null;
  time: string | null;
  set: string;
  file: string;
}

async function run() {
  const real = JSON.parse(fs.readFileSync("tests/fixtures/meter/real/labels.json", "utf8"));
  const newph = JSON.parse(fs.readFileSync("newPH/labels.json", "utf8"));
  const rows: Row[] = [
    ...real.photos
      .filter((p: { exclude?: boolean }) => !p.exclude)
      .map((p: Row & { exclude?: boolean }) => ({ ...p, set: "real" })),
    ...newph.photos.map((p: Row) => ({ ...p, set: "newPH" })),
  ];
  const dirs: Record<string, string> = { real: "tests/fixtures/meter/real", newPH: "newPH" };
  const stats: Record<string, { counted: number; correct: Record<string, number>; lat: number[] }> = {};

  for (const row of rows) {
    const file = path.join(dirs[row.set], row.file);
    const buffer = await prepare(file, "full");
    const started = performance.now();
    const result = await decodeMeterImage(buffer, "full", "MD");
    const latency = Math.round(performance.now() - started);
    const key = row.set;
    stats[key] ??= { counted: 0, correct: { value: 0, date: 0, time: 0 }, lat: [] };
    stats[key].lat.push(latency);
    const expValue = row.value != null ? normValue(row.value) : null;
    const expDate = row.date ? normDate(row.date) : null;
    const expTime = row.time ? normTime(row.time) : null;
    const okValue = expValue == null ? null : normValue(result.value ?? result.special) === expValue;
    const okDate = expDate == null ? null : normDate(result.date) === expDate;
    const okTime = expTime == null ? null : normTime(result.time) === expTime;
    if (okValue != null) {
      stats[key].counted += 1;
      if (okValue) stats[key].correct.value += 1;
    }
    if (okDate != null) {
      stats[key].counted += 1;
      if (okDate) stats[key].correct.date += 1;
    }
    if (okTime != null) {
      stats[key].counted += 1;
      if (okTime) stats[key].correct.time += 1;
    }
    console.log(
      `${row.set} ${row.file.slice(0, 30)} -> value ${result.value ?? result.special ?? "-"} ${okValue == null ? "" : okValue ? "ok" : "WRONG"} | date ${result.date ?? "-"} ${okDate == null ? "" : okDate ? "ok" : "WRONG"} | time ${result.time ?? "-"}${result.ampm ?? ""} ${okTime == null ? "" : okTime ? "ok" : "WRONG"} | ${latency}ms`,
    );
  }
  for (const [set, entry] of Object.entries(stats)) {
    const avg = Math.round(entry.lat.reduce((a, b) => a + b, 0) / entry.lat.length);
    const max = Math.max(...entry.lat);
    const acc = (field: "value" | "date" | "time", total: number) =>
      `${entry.correct[field]}/${total}`;
    const totals = { value: 0, date: 0, time: 0 };
    for (const row of rows.filter((r) => r.set === set)) {
      if (row.value != null) totals.value += 1;
      if (row.date != null) totals.date += 1;
      if (row.time != null) totals.time += 1;
    }
    console.log(
      `\n${set}: value ${acc("value", totals.value)} | date ${acc("date", totals.date)} | time ${acc("time", totals.time)} | avg ${avg}ms | max ${max}ms${set === "newPH" && !newph.confirmed ? " (labels provisional)" : ""}`,
    );
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
