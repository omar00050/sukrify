/* OpenCV.js LCD detector/tracker worker. Source bundled to public/ocr/opencv-lcd.worker.js. */
/* global cv */
importScripts("/opencv/opencv.js");

const DETECT_EVERY = 8;
const DETECT_EVERY_STABLE = 30;
const MAX_CANDIDATES = 8;
const WARP_MARGIN = 0.08;
const DETECT_WIDTH = 480;
const WARP_WIDTH = 720;
// Burst crop sharpness is normalised to this width so the live quality gate's
// thresholds (measured on the live warp) apply to the same pixel scale.
const WARP_QUALITY_WIDTH = 720;
const MAX_WARP_WIDTH = 1000;

let cvPromise = null;
let previousGray = null;
let previousCorners = null;
let frameIndex = 0;
let processedTimes = [];
let queue = Promise.resolve();
let lastDetectionDiagnostics = null;

function ready() {
  if (cvPromise) return cvPromise;
  cvPromise = (async () => {
    let module = self.cv;
    if (typeof module?.then === "function") module = await module;
    if (!module?.Mat) {
      module = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("OpenCV.js init timed out")), 20000);
        if (typeof self.cv === "object") {
          self.cv.onRuntimeInitialized = () => {
            clearTimeout(timeout);
            resolve(self.cv);
          };
        } else {
          clearTimeout(timeout);
          reject(new Error("OpenCV.js did not initialize"));
        }
      });
    }
    if (!module?.Mat) throw new Error("OpenCV.js is unavailable");
    return module;
  })();
  return cvPromise;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function orderQuad(points) {
  const sortedBySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y));
  const sortedByDiff = [...points].sort((a, b) => a.y - a.x - (b.y - b.x));
  return [
    sortedBySum[0],
    sortedByDiff[0],
    sortedBySum[sortedBySum.length - 1],
    sortedByDiff[sortedByDiff.length - 1],
  ];
}

function expandQuad(quad, margin = WARP_MARGIN) {
  const centerX = quad.reduce((sum, point) => sum + point.x, 0) / 4;
  const centerY = quad.reduce((sum, point) => sum + point.y, 0) / 4;
  const scale = 1 + margin * 2;
  return quad.map((point) => ({
    x: clamp(centerX + (point.x - centerX) * scale, 0, 1),
    y: clamp(centerY + (point.y - centerY) * scale, 0, 1),
  }));
}

function pointInQuad(point, quad) {
  let inside = false;
  for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
    const a = quad[i];
    const b = quad[j];
    const intersects =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-9) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function quadGeometry(quad, frameWidth = 1, frameHeight = 1) {
  const widths =
    Math.hypot((quad[1].x - quad[0].x) * frameWidth, (quad[1].y - quad[0].y) * frameHeight) +
    Math.hypot((quad[2].x - quad[3].x) * frameWidth, (quad[2].y - quad[3].y) * frameHeight);
  const heights =
    Math.hypot((quad[3].x - quad[0].x) * frameWidth, (quad[3].y - quad[0].y) * frameHeight) +
    Math.hypot((quad[2].x - quad[1].x) * frameWidth, (quad[2].y - quad[1].y) * frameHeight);
  return { width: Math.max(1e-6, widths / 2), height: Math.max(1e-6, heights / 2) };
}

function polygonArea(quad) {
  let area = 0;
  for (let i = 0; i < quad.length; i += 1) {
    const next = quad[(i + 1) % quad.length];
    area += quad[i].x * next.y - next.x * quad[i].y;
  }
  return Math.abs(area / 2);
}

function toCvPoints(cv, quad, width, height) {
  const values = [];
  for (const point of quad) values.push(point.x * width, point.y * height);
  return cv.matFromArray(4, 1, cv.CV_32FC2, values);
}

function fromCvPoints(data, width, height) {
  const points = [];
  for (let i = 0; i < 4; i += 1) {
    points.push({
      x: clamp(data[i * 2] / width, 0, 1),
      y: clamp(data[i * 2 + 1] / height, 0, 1),
    });
  }
  return orderQuad(points);
}

function smoothCorners(next, previous, alpha) {
  if (!previous) return next;
  return next.map((point, index) => ({
    x: previous[index].x + (point.x - previous[index].x) * alpha,
    y: previous[index].y + (point.y - previous[index].y) * alpha,
  }));
}

function brightnessScore(gray, width, height, quad) {
  const data = gray.data;
  const sampling = 14;
  let insideSum = 0;
  let insideCount = 0;
  for (let sy = 1; sy < sampling; sy += 2) {
    for (let sx = 1; sx < sampling; sx += 2) {
      const u = sx / sampling;
      const v = sy / sampling;
      const top = {
        x: quad[0].x + (quad[1].x - quad[0].x) * u,
        y: quad[0].y + (quad[1].y - quad[0].y) * u,
      };
      const bottom = {
        x: quad[3].x + (quad[2].x - quad[3].x) * u,
        y: quad[3].y + (quad[2].y - quad[3].y) * u,
      };
      const point = {
        x: top.x + (bottom.x - top.x) * v,
        y: top.y + (bottom.y - top.y) * v,
      };
      const x = Math.round(point.x * width);
      const y = Math.round(point.y * height);
      if (x >= 0 && y >= 0 && x < width && y < height) {
        insideSum += data[y * width + x];
        insideCount += 1;
      }
    }
  }
  const center = {
    x: quad.reduce((sum, point) => sum + point.x, 0) / 4,
    y: quad.reduce((sum, point) => sum + point.y, 0) / 4,
  };
  let ringSum = 0;
  let ringCount = 0;
  for (let i = 0; i < quad.length; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % quad.length];
    for (const t of [0.12, 0.3, 0.5, 0.7, 0.88]) {
      const edge = {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      };
      const outward = {
        x: center.x + (edge.x - center.x) * 1.14,
        y: center.y + (edge.y - center.y) * 1.14,
      };
      const x = Math.round(outward.x * width);
      const y = Math.round(outward.y * height);
      if (x >= 0 && y >= 0 && x < width && y < height) {
        ringSum += data[y * width + x];
        ringCount += 1;
      }
    }
  }
  const inside = insideCount ? insideSum / insideCount : 0;
  const ring = ringCount ? ringSum / ringCount : 0;
  return { diff: inside - ring, inside };
}

function digitBlobCount(cv, gray, width, height, quad) {
  const geometry = quadGeometry(quad, width, height);
  const outHeight = 180;
  const outWidth = clamp(Math.round((geometry.width / geometry.height) * outHeight), 160, 420);
  const src = toCvPoints(cv, quad, width, height);
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, [
    0, 0, outWidth, 0, outWidth, outHeight, 0, outHeight,
  ]);
  const transform = cv.getPerspectiveTransform(src, dst);
  const warped = new cv.Mat();
  const binary = new cv.Mat();
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  try {
    cv.warpPerspective(gray, warped, transform, new cv.Size(outWidth, outHeight), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar());
    const blockSize = Math.max(15, (Math.round(outHeight * 0.18) | 1));
    cv.adaptiveThreshold(warped, binary, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, blockSize, 10);
    cv.findContours(binary, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    let count = 0;
    const minimumArea = outWidth * outHeight * 0.0003;
    for (let i = 0; i < contours.size(); i += 1) {
      const rect = cv.boundingRect(contours.get(i));
      const aspect = rect.width / Math.max(1, rect.height);
      if (
        rect.height >= outHeight * 0.16 &&
        rect.width >= outWidth * 0.01 &&
        rect.width * rect.height >= minimumArea &&
        aspect >= 0.05 &&
        aspect <= 1.4
      ) {
        count += 1;
      }
    }
    return Math.min(10, count);
  } finally {
    src.delete();
    dst.delete();
    transform.delete();
    warped.delete();
    binary.delete();
    contours.delete();
    hierarchy.delete();
  }
}

function minAreaQuad(cv, contour, width, height) {
  const rect = cv.minAreaRect(contour);
  if (!rect || rect.size.width < 2 || rect.size.height < 2) return null;
  const angle = (rect.angle * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = rect.size.width / 2;
  const dy = rect.size.height / 2;
  const cx = rect.center.x;
  const cy = rect.center.y;
  const points = [
    { x: cx - dx * cos + dy * sin, y: cy - dx * sin - dy * cos },
    { x: cx + dx * cos + dy * sin, y: cy + dx * sin - dy * cos },
    { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos },
    { x: cx - dx * cos - dy * sin, y: cy - dx * sin + dy * cos },
  ].map((point) => ({
    x: clamp(point.x / width, 0, 1),
    y: clamp(point.y / height, 0, 1),
  }));
  return orderQuad(points);
}

function findQuad(cv, gray, width, height) {
  const blurred = new cv.Mat();
  const edges = new cv.Mat();
  const adaptive = new cv.Mat();
  const bright = new cv.Mat();
  const adaptiveBright = new cv.Mat();
  const contourSources = [];
  try {
    const minDimension = Math.min(width, height);
    const blurSize = Math.max(3, Math.round(minDimension * 0.012) | 1);
    const blockSize = Math.max(15, Math.round(minDimension * 0.06) | 1);
    cv.GaussianBlur(gray, blurred, new cv.Size(blurSize, blurSize), 0, 0, cv.BORDER_DEFAULT);
    cv.Canny(blurred, edges, 45, 135, 3, false);
    cv.adaptiveThreshold(blurred, adaptive, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, blockSize, 8);
    cv.threshold(blurred, bright, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
    cv.adaptiveThreshold(blurred, adaptiveBright, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, blockSize, 8);
    contourSources.push(edges, adaptive, bright, adaptiveBright);

    const candidates = [];
    const seen = new Set();
    const diagnostics = { contours: 0, quads: 0, reasons: [], candidates: [] };
    lastDetectionDiagnostics = diagnostics;
    const frameArea = width * height;
    for (const source of contourSources) {
      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();
      try {
        cv.findContours(source, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
        for (let i = 0; i < contours.size(); i += 1) {
          const contour = contours.get(i);
          diagnostics.contours += 1;
          const area = Math.abs(cv.contourArea(contour));
          if (area < frameArea * 0.025 || area > frameArea * 0.9) continue;
          const perimeter = cv.arcLength(contour, true);
          if (perimeter < 80) continue;
          let quad = null;
          let lastApproxRows = 0;
          for (const epsilon of [0.03, 0.05, 0.09, 0.14]) {
            const approx = new cv.Mat();
            try {
              cv.approxPolyDP(contour, approx, perimeter * epsilon, true);
              lastApproxRows = approx.rows;
              if (approx.rows === 4 && cv.isContourConvex(approx)) {
                quad = fromCvPoints(approx.data32S, width, height);
                break;
              }
            } finally {
              approx.delete();
            }
          }
          let usedFallback = false;
          if (!quad) {
            quad = minAreaQuad(cv, contour, width, height);
            usedFallback = Boolean(quad);
          }
          if (!quad) {
            if (diagnostics.reasons.length < 20) diagnostics.reasons.push({ stage: "approx", rows: lastApproxRows });
            continue;
          }
          diagnostics.quads += 1;
          const geometry = quadGeometry(quad, width, height);
          const aspect = geometry.width / geometry.height;
          if (aspect < 0.55 || aspect > 4.5) {
            if (diagnostics.reasons.length < 20) diagnostics.reasons.push({ stage: "aspect", aspect });
            continue;
          }
          const boundingWidth = Math.max(...quad.map((point) => point.x)) - Math.min(...quad.map((point) => point.x));
          const boundingHeight = Math.max(...quad.map((point) => point.y)) - Math.min(...quad.map((point) => point.y));
          if (boundingWidth < 0.14 || boundingHeight < 0.07) {
            if (diagnostics.reasons.length < 20) diagnostics.reasons.push({ stage: "bounds", boundingWidth, boundingHeight });
            continue;
          }
          const centerX = Math.round((quad.reduce((sum, point) => sum + point.x, 0) / 4) * 20);
          const centerY = Math.round((quad.reduce((sum, point) => sum + point.y, 0) / 4) * 20);
          const key = `${centerX}:${centerY}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const brightness = brightnessScore(gray, width, height, quad);
          const blobs = digitBlobCount(cv, gray, width, height, quad);
          const aspectScore =
            aspect >= 0.7 && aspect <= 1.8
              ? 1
              : clamp(
                  1 -
                    (aspect < 0.7
                      ? 0.7 - aspect
                      : aspect - 1.8),
                  0,
                  1,
                );
          const areaScore = clamp((polygonArea(quad) - 0.02) / 0.35, 0, 1);
          const brightScore = clamp((brightness.diff + 5) / 55, 0, 1);
          const blobScore = clamp(blobs / 4, 0, 1);
          const touchesEdge = quad.some(
            (point) =>
              point.x < 0.015 ||
              point.x > 0.985 ||
              point.y < 0.015 ||
              point.y > 0.985,
          );
          const quadArea = polygonArea(quad);
          const edgePenalty = touchesEdge ? 0.22 : 0;
          const oversizePenalty = quadArea > 0.55 ? (quadArea - 0.55) * 1.2 : 0;
          const score =
            blobScore * 0.3 +
            brightScore * 0.2 +
            aspectScore * 0.3 +
            areaScore * 0.2 -
            (usedFallback ? 0.03 : 0) -
            edgePenalty -
            oversizePenalty;
          if (brightness.diff < 2) {
            if (diagnostics.reasons.length < 20) diagnostics.reasons.push({ stage: "content", blobs, brightness: Math.round(brightness.diff), score });
            continue;
          }
          diagnostics.candidates.push({ score, blobs, brightness: Math.round(brightness.diff), aspect, fallback: usedFallback, quad });
          candidates.push({ quad, score, blobs, brightness: brightness.diff, aspect, area: polygonArea(quad) });
        }
      } finally {
        contours.delete();
        hierarchy.delete();
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    diagnostics.candidates.sort((a, b) => b.score - a.score);
    return candidates.slice(0, MAX_CANDIDATES)[0] ?? null;
  } finally {
    blurred.delete();
    edges.delete();
    adaptive.delete();
    bright.delete();
    adaptiveBright.delete();
  }
}

function findQuadNear(cv, gray, width, height, hint) {
  const xs = hint.map((point) => point.x * width);
  const ys = hint.map((point) => point.y * height);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY);
  const pad = Math.max(16, span * 0.35);
  const x = clamp(Math.floor(minX - pad), 0, Math.max(0, width - 32));
  const y = clamp(Math.floor(minY - pad), 0, Math.max(0, height - 32));
  const w = clamp(Math.ceil(maxX + pad) - x, 32, width - x);
  const h = clamp(Math.ceil(maxY + pad) - y, 32, height - y);
  const roi = gray.roi(new cv.Rect(x, y, w, h));
  try {
    const detection = findQuad(cv, roi, w, h);
    if (!detection || !detection.quad) return null;
    return {
      ...detection,
      quad: detection.quad.map((point) => ({
        x: (point.x * w + x) / width,
        y: (point.y * h + y) / height,
      })),
    };
  } finally {
    roi.delete();
  }
}

function bitmapToGray(cv, bitmap, targetWidth) {
  const scale = Math.min(1, targetWidth / Math.max(1, bitmap.width));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  const rgba = cv.matFromImageData(image);
  const gray = new cv.Mat();
  cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
  rgba.delete();
  return { gray, width, height };
}

function trackQuad(cv, gray, width, height) {
  if (!previousGray || !previousCorners || previousGray.cols !== gray.cols || previousGray.rows !== gray.rows) {
    return null;
  }
  const prevPts = toCvPoints(cv, previousCorners, width, height);
  const nextPts = new cv.Mat();
  const status = new cv.Mat();
  const err = new cv.Mat();
  try {
    cv.calcOpticalFlowPyrLK(
      previousGray,
      gray,
      prevPts,
      nextPts,
      status,
      err,
      new cv.Size(21, 21),
      3,
      new cv.TermCriteria(cv.TERM_CRITERIA_EPS | cv.TERM_CRITERIA_COUNT, 30, 0.01),
    );
    const data = nextPts.data32F;
    const state = status.data;
    for (let i = 0; i < 4; i += 1) {
      if (state[i] !== 1) return null;
      const dx = Math.abs(data[i * 2] / width - previousCorners[i].x);
      const dy = Math.abs(data[i * 2 + 1] / height - previousCorners[i].y);
      if (dx > 0.22 || dy > 0.22) return null;
    }
    return fromCvPoints(data, width, height);
  } catch {
    return null;
  } finally {
    prevPts.delete();
    nextPts.delete();
    status.delete();
    err.delete();
  }
}

function warpGray(cv, gray, width, height, quad, targetWidth) {
  const geometry = quadGeometry(quad, width, height);
  const outWidth = clamp(Math.round(targetWidth), 240, 1200);
  const outHeight = clamp(
    Math.round(outWidth * (geometry.height / geometry.width)),
    120,
    900,
  );
  const src = toCvPoints(cv, quad, width, height);
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, [
    0, 0, outWidth, 0, outWidth, outHeight, 0, outHeight,
  ]);
  const transform = cv.getPerspectiveTransform(src, dst);
  const warped = new cv.Mat();
  try {
    cv.warpPerspective(gray, warped, transform, new cv.Size(outWidth, outHeight), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
    const data = new Uint8Array(warped.data.length);
    data.set(warped.data);
    return { data, width: outWidth, height: outHeight, buffer: data.buffer };
  } finally {
    src.delete();
    dst.delete();
    if (transform) transform.delete();
    warped.delete();
  }
}

function recordTiming(started) {
  const now = performance.now();
  processedTimes.push(now);
  processedTimes = processedTimes.filter((time) => now - time <= 1000);
  return { fps: processedTimes.length, processingMs: now - started };
}

function warpQuality(warped) {
  if (!warped) return { sharpness: 0, glare: 0 };
  const { data, width, height } = warped;
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  let saturated = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 320));
  for (let y = 2; y < height - 2; y += step) {
    for (let x = 2; x < width - 2; x += step) {
      const index = y * width + x;
      const value = data[index];
      const lap =
        4 * value -
        data[index - 1] -
        data[index + 1] -
        data[index - width] -
        data[index + width];
      sum += lap;
      sumSq += lap * lap;
      count += 1;
      if (value >= 245) saturated += 1;
    }
  }
  const mean = count > 0 ? sum / count : 0;
  const variance = count > 0 ? Math.max(0, sumSq / count - mean * mean) : 0;
  return {
    sharpness: Math.round(variance),
    glare: count > 0 ? saturated / count : 0,
  };
}

function warpQualityNormalized(cv, gray, width, height, targetWidth) {
  if (width <= targetWidth) {
    const data = new Uint8Array(gray.data.length);
    data.set(gray.data);
    return warpQuality({ data, width, height });
  }
  const resizedWidth = targetWidth;
  const resizedHeight = Math.max(1, Math.round((height * targetWidth) / width));
  const resized = new cv.Mat();
  try {
    cv.resize(gray, resized, new cv.Size(resizedWidth, resizedHeight), 0, 0, cv.INTER_AREA);
    const data = new Uint8Array(resized.data.length);
    data.set(resized.data);
    return warpQuality({ data, width: resizedWidth, height: resizedHeight });
  } finally {
    resized.delete();
  }
}

async function handleDetect(message) {
  const cv = await ready();
  const started = performance.now();
  const width = message.width;
  const height = message.height;
  const rgba = cv.matFromImageData({
    width,
    height,
    data: new Uint8ClampedArray(message.data),
  });
  const gray = new cv.Mat();
  let corners = null;
  let mode = "searching";
  try {
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    const trackFirst = Boolean(previousCorners && frameIndex % DETECT_EVERY !== 0);
    if (trackFirst) {
      corners = trackQuad(cv, gray, width, height);
      if (corners) mode = "tracking";
    }
    if (!corners) {
      const detection = findQuad(cv, gray, width, height);
      if (detection) {
        corners = detection.quad;
        mode = "detected";
      }
    }
    if (!corners && previousCorners) {
      corners = trackQuad(cv, gray, width, height);
      if (corners) mode = "tracking";
      else previousCorners = null;
    }
    let motionPx = 0;
    if (corners) {
      const alpha = mode === "detected" ? 0.55 : 0.72;
      const smoothed = smoothCorners(corners, previousCorners, alpha);
      if (previousCorners) {
        const displacements = smoothed.map((point, index) => {
          const dx = (point.x - previousCorners[index].x) * width;
          const dy = (point.y - previousCorners[index].y) * height;
          return Math.hypot(dx, dy);
        });
        motionPx = displacements.reduce((total, value) => total + value, 0) / 4;
      }
      corners = smoothed;
      previousCorners = corners;
      mode = "locked";
    }
    let warped = null;
    if (message.warp && corners) {
      warped = warpGray(cv, gray, width, height, corners, message.warpWidth ?? 640);
    }
    const sharpness = warpQuality(warped);
    if (previousGray) previousGray.delete();
    previousGray = gray.clone();
    frameIndex += 1;
    const timing = recordTiming(started);
    return {
      id: message.id,
      type: "detect",
      corners,
      status: corners ? "locked" : "searching",
      mode,
      fps: timing.fps,
      processingMs: timing.processingMs,
      warped,
      quality: {
        sharpness: sharpness.sharpness,
        glare: sharpness.glare,
        motionPx: Math.round(motionPx * 10) / 10,
        motion: Math.min(1, motionPx / Math.max(1, Math.min(width, height))),
        coverage: corners ? polygonArea(corners) : 0,
      },
    };
  } finally {
    rgba.delete();
    gray.delete();
  }
}

async function handleFrame(message) {
  const cv = await ready();
  const started = performance.now();
  const bitmap = message.bitmap;
  const detectWidth = clamp(message.detectWidth || DETECT_WIDTH, 240, 640);
  const warpWidth = clamp(message.warpWidth || WARP_WIDTH, 320, MAX_WARP_WIDTH);
  let detectFrame = null;
  let wideFrame = null;
  let corners = null;
  let mode = "searching";
  let warped = null;
  let motionPx = 0;
  const timing = { draw: 0, detect: 0, track: 0, warp: 0 };
  try {
    const drawStarted = performance.now();
    detectFrame = bitmapToGray(cv, bitmap, detectWidth);
    timing.draw = performance.now() - drawStarted;
    const width = detectFrame.width;
    const height = detectFrame.height;
    const preferTrack = Boolean(message.preferTrack) && Boolean(previousCorners);
    const detectEvery = preferTrack ? DETECT_EVERY_STABLE : DETECT_EVERY;
    const fullDetectFrame = frameIndex % detectEvery === 0;

    if (previousCorners && !fullDetectFrame) {
      const trackStarted = performance.now();
      corners = trackQuad(cv, detectFrame.gray, width, height);
      timing.track = performance.now() - trackStarted;
      if (corners) mode = "tracking";
    }
    if (!corners) {
      const detectStarted = performance.now();
      const near =
        !fullDetectFrame && previousCorners
          ? findQuadNear(cv, detectFrame.gray, width, height, previousCorners)
          : null;
      const detection = near || findQuad(cv, detectFrame.gray, width, height);
      timing.detect = performance.now() - detectStarted;
      if (detection && detection.quad) {
        corners = detection.quad;
        mode = near ? "tracking" : "detected";
      }
    }
    if (corners) {
      const alpha = mode === "detected" ? 0.55 : 0.72;
      const smoothed = smoothCorners(corners, previousCorners, alpha);
      if (previousCorners) {
        const displacements = smoothed.map((point, index) => {
          const dx = (point.x - previousCorners[index].x) * width;
          const dy = (point.y - previousCorners[index].y) * height;
          return Math.hypot(dx, dy);
        });
        motionPx = displacements.reduce((total, value) => total + value, 0) / 4;
      }
      corners = smoothed;
      previousCorners = corners;
      mode = "locked";
    }
    if (message.decode && corners) {
      const warpStarted = performance.now();
      wideFrame = bitmapToGray(cv, bitmap, warpWidth);
      warped = warpGray(cv, wideFrame.gray, wideFrame.width, wideFrame.height, corners, warpWidth);
      timing.warp = performance.now() - warpStarted;
    }
    const sharpness = warpQuality(warped);
    if (previousGray) previousGray.delete();
    previousGray = detectFrame.gray.clone();
    frameIndex += 1;
    const frameTiming = recordTiming(started);
    return {
      id: message.id,
      type: "frame",
      corners,
      status: corners ? "locked" : "searching",
      mode,
      fps: frameTiming.fps,
      processingMs: frameTiming.processingMs,
      warped,
      timing,
      quality: {
        sharpness: sharpness.sharpness,
        glare: sharpness.glare,
        motionPx: Math.round(motionPx * 10) / 10,
        motion: Math.min(1, motionPx / Math.max(1, Math.min(detectFrame.width, detectFrame.height))),
        coverage: corners ? polygonArea(corners) : 0,
      },
    };
  } finally {
    bitmap.close();
    if (detectFrame) detectFrame.gray.delete();
    if (wideFrame) wideFrame.gray.delete();
  }
}

async function handleDetectImage(message) {
  const cv = await ready();
  const bitmap = message.bitmap;
  const maxWidth = 640;
  const scale = Math.min(1, maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  bitmap.close?.();
  const rgba = cv.matFromImageData(image);
  const gray = new cv.Mat();
  try {
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    const detection = findQuad(cv, gray, width, height);
    return {
      id: message.id,
      type: "detect-image",
      corners: detection?.quad ?? null,
      score: detection?.score ?? 0,
      diagnostics: message.debug ? lastDetectionDiagnostics : undefined,
    };
  } finally {
    rgba.delete();
    gray.delete();
  }
}

async function warpRgbaToBlob(cv, rgba, width, height, corners, targetWidth) {
  const geometry = quadGeometry(corners, width, height);
  const outWidth = clamp(Math.round(targetWidth), 240, 1800);
  const outHeight = clamp(Math.round(outWidth * (geometry.height / geometry.width)), 120, 1400);
  const src = toCvPoints(cv, corners, width, height);
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, outWidth, 0, outWidth, outHeight, 0, outHeight]);
  const transform = cv.getPerspectiveTransform(src, dst);
  const warped = new cv.Mat();
  const gray = new cv.Mat();
  try {
    cv.warpPerspective(rgba, warped, transform, new cv.Size(outWidth, outHeight), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
    // Burst quality is measured here so the page never runs a Laplacian on the
    // main thread per captured frame.
    cv.cvtColor(warped, gray, cv.COLOR_RGBA2GRAY);
    const quality = warpQualityNormalized(cv, gray, outWidth, outHeight, WARP_QUALITY_WIDTH);
    const outputCanvas = new OffscreenCanvas(outWidth, outHeight);
    const outputContext = outputCanvas.getContext("2d");
    const output = new ImageData(new Uint8ClampedArray(warped.data), outWidth, outHeight);
    outputContext.putImageData(output, 0, 0);
    const blob = await outputCanvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
    return { blob, width: outWidth, height: outHeight, quality };
  } finally {
    src.delete();
    dst.delete();
    transform.delete();
    warped.delete();
    gray.delete();
  }
}

async function handleWarp(message) {
  const cv = await ready();
  const bitmap = message.bitmap;
  const width = bitmap.width;
  const height = bitmap.height;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  bitmap.close?.();
  const rgba = cv.matFromImageData(image);
  const targetWidth = message.targetWidth ?? 900;
  const expansion = 1 + WARP_MARGIN * 2;
  try {
    const expanded = await warpRgbaToBlob(
      cv,
      rgba,
      width,
      height,
      expandQuad(message.corners),
      targetWidth * expansion,
    );
    const ocr = await warpRgbaToBlob(
      cv,
      rgba,
      width,
      height,
      message.corners,
      targetWidth,
    );
    return {
      id: message.id,
      type: "warp",
      blob: expanded.blob,
      ocrBlob: ocr.blob,
      width: expanded.width,
      height: expanded.height,
      quality: ocr.quality,
    };
  } finally {
    rgba.delete();
  }
}
async function handleInfo(message) {
  const cv = await ready();
  const info = typeof cv.getBuildInformation === "function" ? cv.getBuildInformation() : "";
  const lines = info
    .split(String.fromCharCode(10))
    .map((line) => line.trim())
    .filter((line) => /SIMD|threads|WASM|CPU|Parallel/i.test(line));
  return { id: message.id, type: "info", lines };
}

async function handleReset(message) {
  if (previousGray) previousGray.delete();
  previousGray = null;
  previousCorners = null;
  frameIndex = 0;
  processedTimes = [];
  return { id: message.id, type: "reset", ok: true };
}

self.onmessage = (event) => {
  const message = event.data;
  if (!message || typeof message.id !== "number") return;
  queue = queue
    .then(async () => {
      if (message.type === "detect") return handleDetect(message);
      if (message.type === "frame") return handleFrame(message);
      if (message.type === "detect-image") return handleDetectImage(message);
      if (message.type === "warp") return handleWarp(message);
      if (message.type === "reset") return handleReset(message);
      if (message.type === "info") return handleInfo(message);
      throw new Error(`Unknown OpenCV worker message: ${message.type}`);
    })
    .then((response) => {
      const transfer = [];
      if (response?.warped?.buffer) transfer.push(response.warped.buffer);
      else if (response?.buffer) transfer.push(response.buffer);
      self.postMessage(response, transfer);
    })
    .catch((error) => {
      try {
        self.postMessage({
          id: message.id,
          type: message.type,
          error: error instanceof Error ? error.message : String(error),
        });
      } catch {
        // Ignore postMessage failures during worker teardown.
      }
    });
};
