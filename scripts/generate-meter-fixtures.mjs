import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const outputDir = path.join(process.cwd(), "tests", "fixtures", "meter");
await mkdir(outputDir, { recursive: true });

const DIGIT_SEGMENTS = {
  "0": "abcdef",
  "1": "bc",
  "2": "abdeg",
  "3": "abcdg",
  "4": "bcfg",
  "5": "acdfg",
  "6": "acdefg",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcdfg",
  H: "bcefg",
  L: "def",
  I: "bc",
  O: "abcdef",
};

function segmentsFor(char) {
  return new Set((DIGIT_SEGMENTS[char] ?? "").split(""));
}

function digitRects(char, x, y, width, height, thickness) {
  const on = segmentsFor(char);
  const rects = [];
  const verticalHeight = (height - 3 * thickness) / 2;
  const push = (key, rectX, rectY, rectWidth, rectHeight) => {
    if (on.has(key)) rects.push({ x: rectX, y: rectY, width: rectWidth, height: rectHeight });
  };
  push("a", x + thickness, y, width - thickness * 2, thickness);
  push("b", x + width - thickness, y + thickness, thickness, verticalHeight);
  push("c", x + width - thickness, y + thickness * 2 + verticalHeight, thickness, verticalHeight);
  push("d", x + thickness, y + height - thickness, width - thickness * 2, thickness);
  push("e", x, y + thickness * 2 + verticalHeight, thickness, verticalHeight);
  push("f", x, y + thickness, thickness, verticalHeight);
  push("g", x + thickness, y + thickness + verticalHeight, width - thickness * 2, thickness);
  return rects;
}

function layoutNumber(characters, { x, width, gap }) {
  const placements = [];
  let cursor = x;
  for (const char of characters) {
    const digitWidth = char === "1" ? Math.max(4, width * 0.35) : width;
    placements.push({ char, x: cursor, width: digitWidth });
    cursor += digitWidth + gap;
  }
  return placements;
}

function drawNumber(placements, { y, height, thickness }) {
  return placements.flatMap((placement) =>
    digitRects(placement.char, placement.x, y, placement.width, height, thickness),
  );
}

function between(placements, index) {
  const left = placements[index];
  const right = placements[index + 1];
  if (!left || !right) return left ? left.x + left.width : 0;
  return left.x + left.width + (right.x - (left.x + left.width)) / 2;
}

function buildSvg({
  value,
  month,
  day,
  hour,
  minute,
  meridiem,
  rotate = 0,
  glare = false,
}) {
  const width = 640;
  const height = 360;
  const dateChars = `${String(month).padStart(2, "0")}${String(day).padStart(2, "0")}`;
  const timeChars = `${String(hour).padStart(2, "0").replace(/^0/, " ")}${String(minute).padStart(2, "0")}`.replace(" ", "");
  const valueChars = String(value);
  const valueDigitWidth = valueChars.length > 2 ? 82 : 100;
  const valueGap = 14;
  const valueThickness = 12;
  const smallWidth = 18;
  const smallGap = 11;
  const smallThickness = 3.5;
  const valuePlacements = layoutNumber([...valueChars], { x: 0, width: valueDigitWidth, gap: valueGap });
  const valueTotal = valuePlacements.length
    ? valuePlacements[valuePlacements.length - 1].x + valuePlacements[valuePlacements.length - 1].width
    : 0;
  for (const placement of valuePlacements) placement.x += (width - valueTotal) / 2;
  const dateX = 44;
  const timeCharsForDisplay = timeChars;
  const datePlacements = layoutNumber([...dateChars], { x: dateX, width: smallWidth, gap: smallGap });
  const timeTotal = layoutNumber([...timeCharsForDisplay], { x: 0, width: smallWidth, gap: smallGap });
  const timeWidth = timeTotal.length
    ? timeTotal[timeTotal.length - 1].x + timeTotal[timeTotal.length - 1].width
    : 0;
  const timeX = width - 56 - timeWidth - 70;
  const timePlacements = layoutNumber([...timeCharsForDisplay], { x: timeX, width: smallWidth, gap: smallGap });
  const rects = [
    ...drawNumber(valuePlacements, {
      y: 104,
      height: 170,
      thickness: valueThickness,
    }),
    ...drawNumber(datePlacements, {
      y: 34,
      height: 34,
      thickness: smallThickness,
    }),
    ...drawNumber(timePlacements, {
      y: 34,
      height: 34,
      thickness: smallThickness,
    }),
  ];
  const dateSeparatorX = between(datePlacements, 1);
  const timeSeparatorIndex = timePlacements.length >= 4 ? 1 : 0;
  const timeSeparatorX = between(timePlacements, timeSeparatorIndex);
  const rectangles = rects
    .map(
      (rect) =>
        `<rect x="${rect.x.toFixed(1)}" y="${rect.y.toFixed(1)}" width="${rect.width.toFixed(1)}" height="${rect.height.toFixed(1)}" rx="1.5" fill="#172019"/>`,
    )
    .join("");
  const separators = `
    <rect x="${(dateSeparatorX - 2.5).toFixed(1)}" y="50" width="5" height="4" rx="1" fill="#172019"/>
    <rect x="${(timeSeparatorX - 1.5).toFixed(1)}" y="42" width="3" height="3" rx="1" fill="#172019"/>
    <rect x="${(timeSeparatorX - 1.5).toFixed(1)}" y="59" width="3" height="3" rx="1" fill="#172019"/>
  `;
  const meridiemX = timeX + timeWidth + 18;
  const meridiemText = `<text x="${meridiemX}" y="65" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#172019">${meridiem}</text>`;
  const unitText = `<text x="${width - 64}" y="320" text-anchor="end" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#243128">mg/dL</text>`;
  const glareOverlay = glare
    ? `<defs><linearGradient id="glare" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.3"/><stop offset="0.45" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#102018" stop-opacity="0.14"/></linearGradient></defs><rect width="640" height="360" fill="url(#glare)"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
    <rect width="640" height="360" rx="22" fill="#c3cfb9"/>
    <rect x="8" y="8" width="624" height="344" rx="17" fill="none" stroke="#687465" stroke-width="8"/>
    <g transform="rotate(${rotate} 320 180)">${rectangles}${separators}${meridiemText}</g>
    ${unitText}
    ${glareOverlay}
  </svg>`;
}

const fixtures = [
  {
    name: "136_12-02_12-29PM.png",
    options: { value: 136, month: 12, day: 2, hour: 12, minute: 29, meridiem: "PM" },
  },
  {
    name: "HI_12-02_12-29PM.png",
    options: { value: "HI", month: 12, day: 2, hour: 12, minute: 29, meridiem: "PM" },
  },
  {
    name: "LO_01-15_07-46AM.jpg",
    options: { value: "L0", month: 1, day: 15, hour: 7, minute: 46, meridiem: "AM" },
  },
  {
    name: "87_01-15_07-46AM.jpg",
    options: { value: 87, month: 1, day: 15, hour: 7, minute: 46, meridiem: "AM" },
  },
  {
    name: "518_09-29_07-46AM.jpg",
    options: {
      value: 518,
      month: 9,
      day: 29,
      hour: 7,
      minute: 46,
      meridiem: "AM",
      rotate: 1.4,
      glare: true,
    },
  },
];

for (const fixture of fixtures) {
  const svg = buildSvg(fixture.options);
  let image = sharp(Buffer.from(svg));
  if (fixture.name.endsWith(".jpg")) image = image.jpeg({ quality: 88 });
  else image = image.png();
  await writeFile(path.join(outputDir, fixture.name), await image.toBuffer());
  console.log("Wrote", fixture.name);
}
