import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { decodeMeterImage } from "@/lib/ocr/server-decoder";
import { DIGIT_MODEL_MIN_CONFIDENCE } from "@/lib/ocr/digit-model/shared";

function normValue(value: number | string | null): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.replace(/^0+(?=\d)/, "");
}

interface Sample {
  set: string;
  file: string;
  value: string | null;
}

function labeledSamples(set: string, dir: string, photos: Array<{ file: string; value: number | string | null }>): Sample[] {
  return photos.map((photo) => ({ set, file: path.join(dir, photo.file), value: photo.value == null ? null : normValue(photo.value) }));
}

async function main() {
  const samples: Sample[] = [];
  const real = JSON.parse(fs.readFileSync("tests/fixtures/meter/real/labels.json", "utf8"));
  samples.push(...labeledSamples("real", "tests/fixtures/meter/real", real.photos.filter((p: { exclude?: boolean }) => !p.exclude)));
  const newph = JSON.parse(fs.readFileSync("newPH/labels.json", "utf8"));
  samples.push(...labeledSamples("newPH", "newPH", newph.photos));

  const named: Array<{ file: string; value: string }> = [];
  for (const file of fs.readdirSync("tests/fixtures/meter")) {
    const match = file.match(/^(\d+|HI|LO)_(\d{2})-(\d{2})_/i);
    if (!match || !/\.(png|jpe?g)$/i.test(file)) continue;
    named.push({ file: path.join("tests/fixtures/meter", file), value: normValue(match[1]!.toUpperCase()) });
  }
  samples.push(...named.map((entry) => ({ set: "named", file: entry.file, value: entry.value })));

  const perSet = new Map<string, { total: number; valueOk: number; agree: number; agreeOk: number; disagree: number; skipped: number; saved: number; wrongAccepted: number; noValue: number }>();
  for (const sample of samples) {
    const bucket = perSet.get(sample.set) ?? { total: 0, valueOk: 0, agree: 0, agreeOk: 0, disagree: 0, skipped: 0, saved: 0, wrongAccepted: 0, noValue: 0 };
    perSet.set(sample.set, bucket);
    bucket.total += 1;
    try {
      const buffer = await sharp(sample.file).rotate().resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      const reading = await decodeMeterImage(buffer, "full", "MD");
      const value = normValue(reading.value != null ? String(reading.value) : reading.special);
      const status = reading.classifier?.status ?? "skipped";
      if (value === "") {
        bucket.noValue += 1;
      } else if (sample.value == null) {
        // no label to compare
      } else if (value === sample.value) {
        bucket.valueOk += 1;
      }
      if (status === "agree") {
        bucket.agree += 1;
        if (sample.value != null && value === sample.value) bucket.agreeOk += 1;
        if (sample.value != null && value !== sample.value && value !== "") bucket.wrongAccepted += 1;
        const raw = reading.rawValueConfidence ?? reading.valueConfidence;
        if (raw < 0.55 && reading.valueConfidence >= 0.92 && value === sample.value && value !== "") bucket.saved += 1;
      } else if (status === "disagree") {
        bucket.disagree += 1;
      } else {
        bucket.skipped += 1;
      }
      console.log(
        `${sample.set.padEnd(5)} ${path.basename(sample.file).slice(0, 34).padEnd(34)} -> ${value || "-"} (want ${sample.value ?? "?"}) dm:${status}${reading.classifier ? ` ${(reading.classifier.confidence * 100).toFixed(0)}%` : ""} raw ${Math.round((reading.rawValueConfidence ?? 0) * 100)}%`,
      );
    } catch (error) {
      console.log(`${sample.set} ${sample.file}: ${error instanceof Error ? error.message : error}`);
    }
  }

  console.log(`\nthreshold (min per-digit softmax): ${DIGIT_MODEL_MIN_CONFIDENCE}`);
  for (const [set, bucket] of perSet) {
    console.log(
      `${set.padEnd(5)}: ${bucket.total} photos | value ${bucket.valueOk} | agree ${bucket.agree} (correct ${bucket.agreeOk}, wrong-accepted ${bucket.wrongAccepted}) | disagree ${bucket.disagree} | skipped ${bucket.skipped} | AI saved by agreement ${bucket.saved} | no value ${bucket.noValue}`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
