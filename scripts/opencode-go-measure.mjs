import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const BASE = "https://opencode.ai/inference/go";
const OUT_DIR = path.join(".screenshots", `go-measure-${Date.now()}`);
const SESSION = `sukrify-measure-${Math.random().toString(36).slice(2, 10)}`;
const UA = "sukrify-meter-reader/1.0";
const REQ_TIMEOUT = 30000;
const MAX_SIDE = 1000;

const PASSING = [
  "gemini-4-argon", "glm-5.3-flash", "grok-4.7", "kimi-k3.1-pro", "minimax-m3",
  "minimax-m3.1-flash", "qwen3.7-plus", "qwen3.8-flash", "qwen3.8-max", "qwen4-max", "step-5",
];

function loadKey() {
  if (process.env.OPENCODE_GO_API_KEY) return process.env.OPENCODE_GO_API_KEY;
  const env = fs.readFileSync(".env", "utf8");
  const line = env.split(/\r?\n/).find((l) => l.startsWith("OPENCODE_GO_API_KEY="));
  if (!line) throw new Error("OPENCODE_GO_API_KEY missing");
  return line.slice("OPENCODE_GO_API_KEY=".length).replace(/^["']|["']$/g, "").trim();
}
const KEY = loadKey();
fs.mkdirSync(OUT_DIR, { recursive: true });

const PROMPT =
  'You are reading a photo of a digital electricity meter LCD with seven-segment digits. ' +
  'Return ONLY a JSON object with exactly these keys: "value" (main large reading, digits only, no decimal point), ' +
  '"date" (MM-DD), "time" (12-hour clock as h:mm without AM/PM), "ampm" ("AM" or "PM"). ' +
  'Example: {"value":"123","date":"10-12","time":"1:06","ampm":"AM"}. No other text.';

function headers(extra = {}) {
  return {
    Authorization: `Bearer ${KEY}`,
    "Content-Type": "application/json",
    "User-Agent": UA,
    "x-opencode-session": SESSION,
    ...extra,
  };
}
const SESSION_HEADERS = headers();

async function modelApi(id) {
  const res = await fetch(`${BASE}/v1/models`, { headers: SESSION_HEADERS });
  const body = await res.json();
  const all = body.data ?? body.models ?? body;
  const m = all.find((x) => x.id === id);
  return m?.recommended_api ?? null;
}

async function queryModel(id, api, base64) {
  const started = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), REQ_TIMEOUT);
  try {
    let url;
    let init;
    if (api === "chat-completions") {
      url = `${BASE}/openai/v1/chat/completions`;
      init = {
        method: "POST",
        headers: SESSION_HEADERS,
        body: JSON.stringify({
          model: id,
          temperature: 0,
          max_tokens: 400,
          messages: [{ role: "user", content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64}` } },
          ] }],
        }),
      };
    } else if (api === "messages") {
      url = `${BASE}/anthropic/v1/messages`;
      init = {
        method: "POST",
        headers: headers({ "x-api-key": KEY, "anthropic-version": "2023-06-01" }),
        body: JSON.stringify({
          model: id,
          max_tokens: 400,
          temperature: 0,
          messages: [{ role: "user", content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64 } },
            { type: "text", text: PROMPT },
          ] }],
        }),
      };
    } else if (api === "responses") {
      url = `${BASE}/openai/v1/responses`;
      init = {
        method: "POST",
        headers: SESSION_HEADERS,
        body: JSON.stringify({
          model: id,
          max_output_tokens: 400,
          input: [{ role: "user", content: [
            { type: "input_text", text: PROMPT },
            { type: "input_image", image_url: `data:image/jpeg;base64,${base64}` },
          ] }],
        }),
      };
    } else {
      url = `${BASE}/google/v1beta/models/${id}:generateContent`;
      init = {
        method: "POST",
        headers: headers({ "x-goog-api-key": KEY }),
        body: JSON.stringify({
          contents: [{ parts: [
            { text: PROMPT },
            { inline_data: { mime_type: "image/jpeg", data: base64 } },
          ] }],
          generationConfig: { temperature: 0, maxOutputTokens: 400 },
        }),
      };
    }
    const res = await fetch(url, { ...init, signal: ctl.signal });
    const text = await res.text();
    return { status: res.status, text, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

function extractContent(api, text) {
  try {
    const body = JSON.parse(text);
    if (api === "chat-completions") {
      const c = body?.choices?.[0]?.message?.content;
      return typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => p?.text ?? "").join("") : "";
    }
    if (api === "messages") return (body?.content ?? []).map((p) => p?.text ?? "").join("");
    if (api === "responses") {
      if (typeof body?.output_text === "string") return body.output_text;
      return (body?.output ?? []).flatMap((o) => o?.content ?? []).map((p) => p?.text ?? "").join("");
    }
    return (body?.candidates?.[0]?.content?.parts ?? []).map((p) => p?.text ?? "").join("");
  } catch {
    return "";
  }
}

function parseReading(text) {
  if (!text) return null;
  const m = text.match(/\{[^{}]*\}/s);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

function normValue(v) {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.replace(/^0+(?=\d)/, "");
}
function normDate(v) {
  const m = String(v ?? "").match(/(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
}
function normTime(v) {
  const m = String(v ?? "").match(/(\d{1,2})\s*:\s*(\d{2})/);
  return m ? `${Number(m[1])}:${m[2]}` : "";
}
function normAmpm(v) {
  const s = String(v ?? "").toUpperCase();
  if (s.includes("AM")) return "AM";
  if (s.includes("PM")) return "PM";
  return "";
}

function expectedFrom(photo) {
  const timeRaw = photo.time ?? "";
  const tm = timeRaw.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  return {
    value: photo.value != null ? normValue(photo.value) : null,
    date: photo.date ? normDate(photo.date) : null,
    time: tm ? normTime(`${tm[1]}:${tm[2]}`) : null,
    ampm: tm?.[3] ? normAmpm(tm[3]) : null,
  };
}

function scoreAgainst(reading, expected) {
  if (!reading) return { fields: { value: false, date: false, time: false, ampm: false }, counted: 0, correct: 0 };
  const fields = {};
  let counted = 0;
  let correct = 0;
  for (const f of ["value", "date", "time", "ampm"]) {
    if (expected[f] == null) continue;
    counted += 1;
    const got = f === "value" ? normValue(reading.value) : f === "date" ? normDate(reading.date) : f === "time" ? normTime(reading.time) : normAmpm(reading.ampm);
    fields[f] = got === expected[f];
    if (fields[f]) correct += 1;
  }
  return { fields, counted, correct };
}

async function toJpegBase64(file) {
  const buf = await sharp(file)
    .rotate()
    .resize({ width: MAX_SIDE, withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return buf.toString("base64");
}

async function main() {
  const only = (process.env.GO_MEASURE_MODELS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const models = only.length ? only : PASSING;

  const realLabels = JSON.parse(fs.readFileSync("tests/fixtures/meter/real/labels.json", "utf8"));
  const realPhotos = realLabels.photos.filter((p) => !p.exclude);
  const newph = JSON.parse(fs.readFileSync("newPH/labels.json", "utf8"));
  const newphPhotos = (newph.photos ?? []).map((p) => ({ ...p, provisional: !newph.confirmed }));

  const jobs = [
    ...realPhotos.map((p) => ({ set: "real", dir: "tests/fixtures/meter/real", photo: p })),
    ...newphPhotos.map((p) => ({ set: "newPH", dir: "newPH", photo: p })),
  ];
  console.log(`measuring ${models.length} models x ${jobs.length} photos (real ${realPhotos.length}, newPH ${newphPhotos.length}${newph.confirmed ? "" : ", PROVISIONAL labels"})`);
  console.log(`session ${SESSION}`);

  const results = [];
  for (const id of models) {
    const api = await modelApi(id);
    if (!api) {
      console.log(`skip ${id}: not in live list`);
      continue;
    }
    const row = { id, api, runs: [], stopped: null };
    let realBadly = 0;
    for (const job of jobs) {
      const file = path.join(job.dir, job.photo.file);
      let base64;
      try {
        base64 = await toJpegBase64(file);
      } catch (err) {
        row.runs.push({ set: job.set, file: job.photo.file, error: `image: ${err?.message ?? err}` });
        continue;
      }
      let content = "";
      let status = 0;
      let latencyMs = 0;
      let error = null;
      try {
        const res = await queryModel(id, api, base64);
        status = res.status;
        latencyMs = res.latencyMs;
        if (res.status >= 200 && res.status < 300) content = extractContent(api, res.text);
        else error = `${res.status} ${res.text.slice(0, 140).replace(/\s+/g, " ")}`;
      } catch (err) {
        error = err?.name === "AbortError" ? "timeout" : String(err?.message ?? err);
      }
      const reading = parseReading(content);
      const expected = expectedFrom(job.photo);
      const score = scoreAgainst(reading, expected);
      row.runs.push({ set: job.set, file: job.photo.file, status, latencyMs, reading, expected, score, error });
      if (job.set === "real") {
        const valueWrong = expected.value != null && !score.fields.value;
        const mostlyWrong = score.counted >= 2 && score.correct <= Math.floor(score.counted / 2);
        if (valueWrong || mostlyWrong) realBadly += 1;
        if (realBadly >= 5) {
          row.stopped = `stopped after ${realBadly} badly failed real photos`;
          break;
        }
      }
    }
    const summarize = (set) => {
      const runs = row.runs.filter((r) => r.set === set && !r.error);
      const acc = (f) => {
        const counted = runs.filter((r) => r.expected[f] != null);
        const ok = counted.filter((r) => r.score.fields[f]).length;
        return `${ok}/${counted.length}`;
      };
      const lat = runs.map((r) => r.latencyMs).filter(Boolean);
      return {
        value: acc("value"), date: acc("date"), time: acc("time"), ampm: acc("ampm"),
        avg: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : 0,
        max: lat.length ? Math.max(...lat) : 0,
        failures: row.runs.filter((r) => r.set === set && (!r.reading || r.error)).length,
      };
    };
    const real = summarize("real");
    const np = summarize("newPH");
    console.log(
      `${id} [${api}] real V ${real.value} D ${real.date} T ${real.time} AP ${real.ampm} fail ${real.failures} ${real.avg}/${real.max}ms | newPH${newph.confirmed ? "" : "~"} V ${np.value} D ${np.date} T ${np.time} AP ${np.ampm} fail ${np.failures} ${np.avg}/${np.max}ms` +
        (row.stopped ? ` | ${row.stopped}` : ""),
    );
    results.push(row);
  }

  fs.writeFileSync(path.join(OUT_DIR, "results.json"), JSON.stringify({ session: SESSION, staleNote: newph.confirmed ? null : "newPH labels provisional", results }, null, 2));
  console.log(`results: ${OUT_DIR}`);
  console.log("\n=== SUMMARY ===");
  console.log("model | real V/D/T/AP | real avg/max | newPH V/D/T/AP | newPH avg/max | stopped");
  for (const r of results) {
    const summarize = (set) => {
      const runs = r.runs.filter((x) => x.set === set && !x.error);
      const acc = (f) => {
        const counted = runs.filter((x) => x.expected[f] != null);
        return `${counted.filter((x) => x.score.fields[f]).length}/${counted.length}`;
      };
      const lat = runs.map((x) => x.latencyMs).filter(Boolean);
      return {
        acc: `${acc("value")}/${acc("date")}/${acc("time")}/${acc("ampm")}`,
        lat: lat.length ? `${Math.round(lat.reduce((a, b) => a + b, 0) / lat.length)}/${Math.max(...lat)}` : "-/-",
      };
    };
    const real = summarize("real");
    const np = summarize("newPH");
    console.log(`${r.id} | ${real.acc} | ${real.lat} | ${np.acc} | ${np.lat} | ${r.stopped ?? ""}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
