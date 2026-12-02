import { readdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { decodeSevenSegment } from "@/lib/ocr/seven-segment/decoder";

const FIXTURE_DIR = path.join(process.cwd(), "tests", "fixtures", "meter");
const NAME_PATTERN =
  /^(HI|LO|\d{2,3})_(\d{2})-(\d{2})_(\d{1,2})-(\d{2})(AM|PM)\.(png|jpe?g)$/i;

interface Fixture {
  file: string;
  value: number | "HI" | "LO";
  month: number;
  day: number;
  hour: number;
  minute: number;
  meridiem: "AM" | "PM";
}

function fixtures(): Fixture[] {
  return readdirSync(FIXTURE_DIR)
    .filter((file) => NAME_PATTERN.test(file))
    .sort()
    .map((file) => {
      const match = file.match(NAME_PATTERN)!;
      return {
        file,
        value: /^\d+$/.test(match[1]!) ? Number(match[1]) : (match[1] as "HI" | "LO"),
        month: Number(match[2]),
        day: Number(match[3]),
        hour: Number(match[4]),
        minute: Number(match[5]),
        meridiem: match[6]!.toUpperCase() as "AM" | "PM",
      };
    });
}

describe("seven-segment fixtures", () => {
  it("decodes every named fixture and reports accuracy", async () => {
    const all = fixtures();
    expect(all.length).toBeGreaterThan(0);
    let valueCorrect = 0;
    let dateCorrect = 0;
    let timeCorrect = 0;
    let fullCorrect = 0;
    const failures: string[] = [];

    for (const fixture of all) {
      const buffer = await sharp(path.join(FIXTURE_DIR, fixture.file))
        .greyscale()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const result = decodeSevenSegment({
        width: buffer.info.width,
        height: buffer.info.height,
        data: new Uint8Array(buffer.data),
      });
      const actualValue = result.special ?? result.value;
      const valueOk = actualValue === fixture.value;
      const dateOk =
        result.date?.month === fixture.month && result.date?.day === fixture.day;
      const timeOk =
        result.time?.hour ===
          (fixture.meridiem === "PM" && fixture.hour !== 12
            ? fixture.hour + 12
            : fixture.meridiem === "AM" && fixture.hour === 12
              ? 0
              : fixture.hour) &&
        result.time?.minute === fixture.minute &&
        result.meridiem === fixture.meridiem;
      if (valueOk) valueCorrect += 1;
      if (dateOk) dateCorrect += 1;
      if (timeOk) timeCorrect += 1;
      if (valueOk && dateOk && timeOk) fullCorrect += 1;
      else {
        failures.push(
          `${fixture.file}: expected ${fixture.value} ${fixture.month}-${fixture.day} ${fixture.hour}:${fixture.minute}${fixture.meridiem}; got ${actualValue} ${result.dateRaw || "-"} ${result.timeRaw || "-"} ${result.meridiem ?? "-"} (conf ${result.confidence})`,
        );
      }
    }

    const count = all.length;
    console.log(
      `Fixture accuracy: value ${valueCorrect}/${count}, date ${dateCorrect}/${count}, time ${timeCorrect}/${count}, full ${fullCorrect}/${count}`,
    );
    if (failures.length > 0) console.log(failures.join("\n"));
    expect(fullCorrect).toBe(count);
  }, 30_000);
});
