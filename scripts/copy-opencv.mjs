import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "node_modules", "@techstark", "opencv-js", "dist", "opencv.js");
const license = path.join(root, "node_modules", "@techstark", "opencv-js", "LICENSE");
const targetDir = path.join(root, "public", "opencv");

await mkdir(targetDir, { recursive: true });
await copyFile(source, path.join(targetDir, "opencv.js"));
await copyFile(license, path.join(targetDir, "LICENSE.txt"));

const notice = [
  "OpenCV.js",
  "Copyright (C) 2000-2025, Intel Corporation, all rights reserved.",
  "Copyright (C) 2009-2011, Willow Garage Inc., all rights reserved.",
  "Copyright (C) 2009-2016, NVIDIA Corporation, all rights reserved.",
  "Copyright (C) 2010-2013, Advanced Micro Devices, Inc., all rights reserved.",
  "Copyright (C) 2015-2025, OpenCV Foundation, all rights reserved.",
  "Copyright (C) 2015-2016, Itseez Inc., all rights reserved.",
  "Copyright (C) 2019-2025, Xperience AI, all rights reserved.",
  "Licensed under the Apache License, Version 2.0. See LICENSE.txt.",
  "",
].join("\n");
await writeFile(path.join(targetDir, "NOTICE.txt"), notice, "utf8");

const stats = await readFile(path.join(targetDir, "opencv.js"));
console.log(`Copied OpenCV.js (${(stats.length / 1024 / 1024).toFixed(1)} MB) to public/opencv`);
