import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import pngToIco from "png-to-ico";

const root = process.cwd();
const publicDir = path.join(root, "public");
const iconDir = path.join(publicDir, "icons");
await mkdir(iconDir, { recursive: true });

const mark = await readFile(path.join(publicDir, "logo-mark.svg"));

async function png(size, output) {
  await sharp(mark, { density: 384 }).resize(size, size).png().toFile(path.join(publicDir, output));
}

await Promise.all([
  png(16, "favicon-16.png"),
  png(32, "favicon-32.png"),
  png(180, "apple-touch-icon.png"),
  png(192, "icons/icon-192.png"),
  png(512, "icons/icon-512.png"),
]);

const maskableSvg = Buffer.from(`<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="#0F766E"/>
  <g transform="translate(76 76) scale(5.625)">
    <rect width="64" height="64" rx="15" fill="#0B5F59"/>
    <path d="M32 10.5c.7 0 1.35.3 1.8.85 2.9 3.55 12.7 15.8 12.7 24.65 0 8.15-6.5 14.5-14.5 14.5S17.5 44.15 17.5 36c0-8.85 9.8-21.1 12.7-24.65.45-.55 1.1-.85 1.8-.85Z" fill="#F0FDFA"/>
    <path d="M20.5 35.5h6.2l2.6-5.4 4 11 2.6-5.6h7.6" stroke="#0F766E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`);
await sharp(maskableSvg).png().toFile(path.join(iconDir, "maskable-512.png"));
await sharp(maskableSvg).resize(192, 192).png().toFile(path.join(iconDir, "maskable-192.png"));

const icoBuffers = await Promise.all(
  ["favicon-16.png", "favicon-32.png"].map((file) => readFile(path.join(publicDir, file))),
);
const ico = await pngToIco(icoBuffers);
await writeFile(path.join(publicDir, "favicon.ico"), ico);

const icon32 = await readFile(path.join(publicDir, "favicon-32.png"));
await writeFile(path.join(root, "src", "app", "icon.png"), icon32);
const apple = await readFile(path.join(publicDir, "apple-touch-icon.png"));
await writeFile(path.join(root, "src", "app", "apple-icon.png"), apple);

console.log("Generated favicon, apple touch icon, PWA icons, and maskable icon.");
