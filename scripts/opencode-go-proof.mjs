import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const BASE = "https://opencode.ai/inference/go";
const OUT_DIR = path.join(".screenshots", `go-proof-${Date.now()}`);
const SESSION = `sukrify-proof-${Math.random().toString(36).slice(2, 10)}`;
const UA = "sukrify-meter-reader/1.0";
const REQ_TIMEOUT = 25000;

function loadKey() {
  if (process.env.OPENCODE_GO_API_KEY) return process.env.OPENCODE_GO_API_KEY;
  const env = fs.readFileSync(".env", "utf8");
  const line = env.split(/\r?\n/).find((l) => l.startsWith("OPENCODE_GO_API_KEY="));
  if (!line) throw new Error("OPENCODE_GO_API_KEY missing");
  return line.slice("OPENCODE_GO_API_KEY=".length).replace(/^["']|["']$/g, "").trim();
}

const KEY = loadKey();
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEGMENTS = {
  0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc",
  5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg",
};
const LONG = { a: [0, 0, 1, 0], d: [0, 1, 1, 1], g: [0, 0.5, 1, 0.5] };
const SHORT = { b: [1, 0, 1, 0.5], c: [1, 0.5, 1, 1], e: [0, 0.5, 0, 1], f: [0, 0, 0, 0.5] };

function digitSvg(d, x, y, w, h, thick, color) {
  if (d === "-") {
    return `<line x1="${x + thick}" y1="${y + h / 2}" x2="${x + w - thick}" y2="${y + h / 2}" stroke="${color}" stroke-width="${thick}" stroke-linecap="round"/>`;
  }
  const on = SEGMENTS[d] ?? "";
  let out = "";
  for (const s of "abcdefg") {
    if (!on.includes(s)) continue;
    const [x1, y1, x2, y2] = LONG[s] ?? SHORT[s];
    const inset = thick * 0.62;
    const px1 = x + x1 * w + (x1 === x2 ? 0 : x1 === 0 ? inset : -inset);
    const py1 = y + y1 * h + (y1 === y2 ? 0 : y1 === 0 ? inset : -inset);
    const px2 = x + x2 * w + (x1 === x2 ? 0 : x2 === 0 ? inset : -inset);
    const py2 = y + y2 * h + (y1 === y2 ? 0 : y2 === 0 ? inset : -inset);
    out += `<line x1="${px1}" y1="${py1}" x2="${px2}" y2="${py2}" stroke="${color}" stroke-width="${thick}" stroke-linecap="round"/>`;
  }
  return out;
}

function randomReading(rng) {
  const value = String(Math.floor(rng() * 900) + 100);
  const mm = String(Math.floor(rng() * 12) + 1).padStart(2, "0");
  const dd = String(Math.floor(rng() * 28) + 1).padStart(2, "0");
  const hour = Math.floor(rng() * 12) + 1;
  const minute = String(Math.floor(rng() * 60)).padStart(2, "0");
  const ampm = rng() < 0.5 ? "AM" : "PM";
  return { value, date: `${mm}-${dd}`, time: `${hour}:${minute}`, ampm };
}

async function renderImage(reading) {
  const W = 1200, H = 800;
  const light = 55 + Math.random() * 20;
  const bg = `hsl(${130 + Math.random() * 40}, ${6 + Math.random() * 8}%, ${light}%)`;
  const bg2 = `hsl(${120 + Math.random() * 30}, ${6 + Math.random() * 8}%, ${light - 14}%)`;
  const ink = `hsl(${140 + Math.random() * 20}, ${8 + Math.random() * 6}%, ${7 + Math.random() * 4}%)`;
  let s = "";
  const valW = 170, valH = 300, valGap = 34, thick = 30 + Math.random() * 6;
  const valueTotal = reading.value.length * valW + (reading.value.length - 1) * valGap;
  let x = (W - valueTotal) / 2;
  const y = 150;
  for (const ch of reading.value) {
    s += digitSvg(ch, x, y, valW, valH, thick, ink);
    x += valW + valGap;
  }
  const smallW = 52, smallH = 92, smallGap = 12, sThick = 10;
  const dateW = reading.date.length * smallW + (reading.date.length - 1) * smallGap;
  const timeW = reading.time.length * smallW + (reading.time.length - 1) * smallGap;
  const rowY = 560;
  const totalW = dateW + 90 + timeW + 130;
  let cx = (W - totalW) / 2;
  for (const ch of reading.date) {
    s += digitSvg(ch, cx, rowY, smallW, smallH, sThick, ink);
    cx += smallW + smallGap;
  }
  cx += 60;
  for (const ch of reading.time) {
    if (ch === ":") {
      s += `<circle cx="${cx + 8}" cy="${rowY + smallH * 0.3}" r="5" fill="${ink}"/><circle cx="${cx + 8}" cy="${rowY + smallH * 0.72}" r="5" fill="${ink}"/>`;
      cx += 24;
    } else {
      s += digitSvg(ch, cx, rowY, smallW, smallH, sThick, ink);
      cx += smallW + smallGap;
    }
  }
  cx += 40;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/>
  </linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="26" y="26" width="${W - 52}" height="${H - 52}" rx="26" fill="none" stroke="${ink}" stroke-opacity="0.35" stroke-width="6"/>
  ${s}
  <text x="${cx}" y="${rowY + smallH}" font-family="Arial, Helvetica, sans-serif" font-size="46" font-weight="600" fill="${ink}">${reading.ampm}</text>
  <text x="${W / 2}" y="${y + valH + 90}" text-anchor="middle" font-family="Arial, sans-serif" font-size="34" fill="${ink}" opacity="0.55">kWh</text>
</svg>`;
  const angle = (Math.random() - 0.5) * 5;
  return sharp(Buffer.from(svg))
    .rotate(angle, { background: "#00000000" })
    .resize(W, H, { fit: "fill" })
    .png()
    .toBuffer();
}

const PROMPT =
  'You are reading a photo of a digital electricity meter LCD with seven-segment digits. ' +
  'Return ONLY a JSON object with exactly these keys: "value" (main large reading, digits only, no decimal point), ' +
  '"date" (MM-DD), "time" (12-hour clock as h:mm without AM/PM), "ampm" ("AM" or "PM"). ' +
  'Example: {"value":"123","date":"10-12","time":"1:06","ampm":"AM"}. No other text.';

async function callJson(url, init) {
  const started = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), REQ_TIMEOUT);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    const text = await res.text();
    return { status: res.status, text, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

function headers(extra = {}) {
  return {
    Authorization: `Bearer ${KEY}`,
    "Content-Type": "application/json",
    "User-Agent": UA,
    "x-opencode-session": SESSION,
    ...extra,
  };
}

function contentFromChat(body) {
  const c = body?.choices?.[0]?.message?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((p) => p?.text ?? "").join("");
  return "";
}

function contentFromAnthropic(body) {
  return (body?.content ?? []).map((p) => p?.text ?? "").join("");
}

function contentFromResponses(body) {
  if (typeof body?.output_text === "string") return body.output_text;
  return (body?.output ?? [])
    .flatMap((o) => o?.content ?? [])
    .map((p) => p?.text ?? "")
    .join("");
}

function contentFromGemini(body) {
  return (body?.candidates?.[0]?.content?.parts ?? []).map((p) => p?.text ?? "").join("");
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

function scoreReading(reading, expected) {
  if (!reading) return { fields: { value: false, date: false, time: false, ampm: false }, exact: false };
  const fields = {
    value: normValue(reading.value) === normValue(expected.value),
    date: normDate(reading.date) === normDate(expected.date),
    time: normTime(reading.time) === normTime(expected.time),
    ampm: normAmpm(reading.ampm) === normAmpm(expected.ampm),
  };
  return { fields, exact: Object.values(fields).every(Boolean) };
}

async function queryModel(model, mediaType, base64, api) {
  if (api === "chat-completions") {
    return callJson(`${BASE}/openai/v1/chat/completions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        model: model.id,
        temperature: 0,
        max_tokens: 400,
        messages: [{
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: `data:${mediaType};base64,${base64}` } },
          ],
        }],
      }),
    });
  }
  if (api === "messages") {
    return callJson(`${BASE}/anthropic/v1/messages`, {
      method: "POST",
      headers: headers({ "x-api-key": KEY, "anthropic-version": "2023-06-01" }),
      body: JSON.stringify({
        model: model.id,
        max_tokens: 400,
        temperature: 0,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
            { type: "text", text: PROMPT },
          ],
        }],
      }),
    });
  }
  if (api === "responses") {
    return callJson(`${BASE}/openai/v1/responses`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        model: model.id,
        max_output_tokens: 400,
        input: [{
          role: "user",
          content: [
            { type: "input_text", text: PROMPT },
            { type: "input_image", image_url: `data:${mediaType};base64,${base64}` },
          ],
        }],
      }),
    });
  }
  if (api === "generate-content" || api === "interactions") {
    return callJson(`${BASE}/google/v1beta/models/${model.id}:generateContent`, {
      method: "POST",
      headers: headers({ "x-goog-api-key": KEY }),
      body: JSON.stringify({
        contents: [{ parts: [
          { text: PROMPT },
          { inline_data: { mime_type: mediaType, data: base64 } },
        ] }],
        generationConfig: { temperature: 0, maxOutputTokens: 400 },
      }),
    });
  }
  throw new Error(`unknown api ${api}`);
}

function extractContent(api, text) {
  try {
    const body = JSON.parse(text);
    if (api === "chat-completions") return contentFromChat(body);
    if (api === "messages") return contentFromAnthropic(body);
    if (api === "responses") return contentFromResponses(body);
    return contentFromGemini(body);
  } catch {
    return "";
  }
}

const NAMED = [
  "deepseek-v4.1-flash", "claude-haiku-5-5", "gpt-6-luna", "gpt-5.6-luna",
  "gemini-4-argon", "kimi-k3", "kimi-k3.1-pro", "qwen3.8-flash",
  "mimo-v2.6-flash", "glm-5.3-flash",
];

async function main() {
  const listRes = await fetch(`${BASE}/v1/models`, { headers: headers() });
  const listJson = await listRes.json();
  const all = listJson.data ?? listJson.models ?? listJson;
  const imageChat = all.filter(
    (m) => m.type === "chat" && (m.modalities?.input ?? []).some((x) => String(x).startsWith("image/")),
  );
  const imageIds = new Set(imageChat.map((m) => m.id));
  const missingNamed = NAMED.filter((id) => !imageIds.has(id));
  const only = (process.env.GO_PROOF_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const candidates = imageChat
    .filter((m) => !only.length || only.includes(m.id))
    .map((m) => ({
      id: m.id,
      api: m.recommended_api,
      baseUrls: Object.fromEntries(Object.entries(m.api ?? {}).map(([k, v]) => [k, v.base_url])),
      named: NAMED.includes(m.id),
    }));

  console.log(`session ${SESSION}`);
  console.log(`live image-capable chat models: ${candidates.length}`);
  if (missingNamed.length) console.log(`named candidates absent from live list: ${missingNamed.join(", ")}`);
  for (const c of candidates) console.log(`  - ${c.id} [${c.api}]${c.named ? " (named)" : ""}`);

  const images = [];
  for (let i = 0; i < 3; i += 1) {
    const reading = randomReading(Math.random);
    const png = await renderImage(reading);
    const file = path.join(OUT_DIR, `synthetic-${i + 1}.png`);
    fs.writeFileSync(file, png);
    images.push({ reading, file, png });
  }
  console.log(`synthetic images: ${images.map((im) => JSON.stringify(im.reading)).join(" | ")}`);

  const results = [];
  const queue = [...candidates];
  const concurrency = 5;

  async function testModel(model) {
    const row = { id: model.id, api: model.api, named: model.named, attempts: [], pass: false, error: null };
    for (const img of images) {
      let content = "";
      let status = 0;
      let latencyMs = 0;
      try {
        const res = await queryModel(model, "image/png", img.png.toString("base64"), model.api);
        status = res.status;
        latencyMs = res.latencyMs;
        if (res.status >= 200 && res.status < 300) content = extractContent(model.api, res.text);
        else row.error = `${res.status} ${res.text.slice(0, 180).replace(/\s+/g, " ")}`;
      } catch (err) {
        row.error = err?.name === "AbortError" ? "timeout" : String(err?.message ?? err);
      }
      const reading = parseReading(content);
      const score = scoreReading(reading, img.reading);
      row.attempts.push({ status, latencyMs, reading, score, content: content.slice(0, 300) });
    }
    row.pass = row.attempts.length === 3 && row.attempts.every((a) => a.score.exact);
    const acc = (f) => `${row.attempts.filter((a) => a.score.fields[f]).length}/3`;
    console.log(
      `${row.pass ? "PASS" : "fail"}  ${row.id} [${row.api}] value ${acc("value")} date ${acc("date")} time ${acc("time")} ampm ${acc("ampm")}` +
        (row.error ? `  err: ${row.error}` : ""),
    );
    return row;
  }

  async function worker() {
    while (queue.length) {
      const model = queue.shift();
      try {
        results.push(await testModel(model));
      } catch (err) {
        results.push({ id: model.id, api: model.api, named: model.named, attempts: [], pass: false, error: String(err) });
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const totalRequests = results.reduce((n, r) => n + r.attempts.length, 0);
  const passing = results.filter((r) => r.pass);
  console.log("\n=== PROOF SUMMARY ===");
  console.log(`total Go requests: ${totalRequests} (max 3/model)`);
  console.log("model | api | proof | value | date | time | ampm | avg ms | max ms");
  for (const r of results.sort((a, b) => Number(b.pass) - Number(a.pass) || a.id.localeCompare(b.id))) {
    const lat = r.attempts.map((a) => a.latencyMs).filter(Boolean);
    const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : 0;
    const acc = (f) => `${r.attempts.filter((a) => a.score.fields[f]).length}/3`;
    console.log(
      `${r.id} | ${r.api} | ${r.pass ? "PASS" : "FAIL"} | ${acc("value")} | ${acc("date")} | ${acc("time")} | ${acc("ampm")} | ${avg} | ${Math.max(0, ...lat)}`,
    );
  }
  console.log(`passing models: ${passing.length ? passing.map((p) => p.id).join(", ") : "none"}`);

  fs.writeFileSync(
    path.join(OUT_DIR, "results.json"),
    JSON.stringify({ session: SESSION, totalRequests, missingNamed, images: images.map((i) => i.reading), results }, null, 2),
  );
  console.log(`results: ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
