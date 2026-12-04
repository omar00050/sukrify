import { expect, test, type Page } from "@playwright/test";

// Production-build regression coverage for the batch OCR pipeline:
// - every row must reach a terminal state (fields rendered or a retryable
//   error) within the row deadline, even when one pipeline step stalls;
// - a stalled step must not block the other queued rows;
// - rows restored from IndexedDB after a reload must be re-processed;
// - gallery and camera captures must both settle.

const ROW_DEADLINE_MS = 22_000;
const TWO_ROWS_BUDGET_MS = ROW_DEADLINE_MS * 2 + 15_000;
// One account for the whole file: signup is rate limited (5/hour/IP) and must
// not be exhausted by a five-test suite.
const CREDENTIALS = { email: "", password: "OcrTest!2026" };

async function login(page: Page) {
  await page.goto("/en/login");
  await page.locator("#auth-email").fill(CREDENTIALS.email);
  await page.locator("#auth-password").fill(CREDENTIALS.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard/);
}

async function createPatient(page: Page): Promise<string> {
  await page.getByRole("button", { name: "New patient profile" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name").fill("OCR Patient");
  await dialog.getByLabel("Public display name").fill("O. Patient");
  await dialog.getByRole("button", { name: "Create profile" }).click();
  await expect(page).toHaveURL(/\/en\/profile\//);
  return new URL(page.url()).pathname.split("/").pop() ?? "";
}

// A row settles when it is no longer in the queued/processing shell: the value
// field is rendered (ready or retryable-error state).
function settledRows(page: Page) {
  return page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('article[id^="draft-"]'));
    return rows.map((row) => ({
      id: row.id,
      settled: Boolean(row.querySelector('input[id^="draft-value-"]')),
      error: /couldn't read|تعذّرت/i.test(row.textContent ?? ""),
      text: (row.textContent ?? "").replace(/\s+/g, " ").slice(0, 140),
    }));
  });
}

async function waitForAllSettled(page: Page, expected: number, timeoutMs: number) {
  const started = Date.now();
  await expect
    .poll(
      async () => {
        const rows = await settledRows(page);
        return rows.length === expected && rows.every((row) => row.settled);
      },
      { timeout: timeoutMs, intervals: [250] },
    )
    .toBe(true);
  return Date.now() - started;
}

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

async function uploadPhotos(page: Page, files: string[]) {
  await page.locator('input[type="file"]').setInputFiles(files);
  for (let index = 0; index < files.length; index += 1) {
    const dialog = page.getByRole("dialog").filter({ hasText: "Frame the meter screen" });
    await expect(dialog).toBeVisible();
    // "Use full image" is always available and keeps the fixture intact.
    await dialog.getByRole("button", { name: "Use full image" }).click();
  }
  await expect(page.locator('article[id^="draft-"]')).toHaveCount(files.length);
}

function fixtures(count: number): string[] {
  // Tracked meter fixtures (value 518 / 87 / LO) so the specs run on a fresh clone.
  return [
    "tests/fixtures/meter/518_09-29_07-46AM.jpg",
    "tests/fixtures/meter/87_01-15_07-46AM.jpg",
    "tests/fixtures/meter/LO_01-15_07-46AM.jpg",
  ].slice(0, count);
}

async function waitForDraftPersisted(page: Page, patientId: string) {
  await expect
    .poll(
      async () =>
        page.evaluate(async (id) => {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open("sukrify-offline");
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          return new Promise<number>((resolve) => {
            const get = db.transaction("drafts", "readonly").objectStore("drafts").get(id);
            get.onsuccess = () =>
              resolve(
                ((get.result as { rows?: unknown[] } | undefined)?.rows ?? []).length,
              );
            get.onerror = () => resolve(0);
          });
        }, patientId),
      { timeout: 15_000, intervals: [200] },
    )
    .toBeGreaterThan(0);
}

test.describe("batch OCR settlement", () => {
  test.describe.configure({ timeout: 240_000 });

  test.use({
    viewport: { width: 412, height: 915 },
    extraHTTPHeaders: { "accept-language": "en-US" },
  });

  test.beforeAll(async ({ playwright }) => {
    CREDENTIALS.email = `ocr-${Date.now()}-${Math.floor(Math.random() * 1e5)}@example.com`;
    const api = await playwright.request.newContext({ baseURL: "http://127.0.0.1:3225" });
    const signup = await api.post("/api/auth/signup", {
      data: { name: "OCR Tester", email: CREDENTIALS.email, password: CREDENTIALS.password },
    });
    expect(signup.status()).toBe(201);
    await api.dispose();
  });

  test.beforeEach(async ({ page }) => {
    // Block AI calls: the free chain would hit real providers from the e2e env.
    await page.route("**/api/ocr", (route) => {
      if (route.request().method() === "POST") {
        return route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "disabled_in_test" }),
        });
      }
      return route.continue();
    });
    await throttle(page);
  });

  test("three gallery photos settle and the queue reports no analysis", async ({ page }) => {
    await login(page);
    const patientId = await createPatient(page);
    await page.goto(`/en/profile/${patientId}/batch?mode=upload`);

    await uploadPhotos(page, fixtures(3));
    const elapsed = await waitForAllSettled(page, 3, 60_000);
    expect(elapsed).toBeLessThan(45_000);
    await expect(page.getByText(/Analyzing \d+ images?…/)).toHaveCount(0);
  });

  test.describe("stalled encoder", () => {
    test.use({ serviceWorkers: "block" });

    test("a stalled image encoder cannot strand a row or block the queue", async ({ page }) => {
      // Force the device pipeline to fail fast so the server fallback runs...
      await page.route("**/ocr/seven-segment.worker.js", (route) => route.abort());
    await page.route("**/tesseract/**", (route) => route.abort());
    await page.route("**/traineddata/**", (route) => route.abort());
    // ...then stall the FileReader used to encode the server request image,
    // which simulates the Android decoder stalls seen in production.
    await page.addInitScript(() => {
      const original = FileReader.prototype.readAsDataURL;
      FileReader.prototype.readAsDataURL = function readAsDataURL(blob: Blob) {
        if ((window as unknown as { __sukrifyStallFileReader?: boolean }).__sukrifyStallFileReader) {
          return; // no load/error events ever fire
        }
        return original.call(this, blob);
      };
      // Tesseract spawns a blob worker that main-thread routing cannot block;
      // refuse it so the device pipeline really fails and the server runs.
      const RealWorker = window.Worker;
      window.Worker = class extends RealWorker {
        constructor(url: string | URL, options?: WorkerOptions) {
          if (
            String(url).startsWith("blob:") &&
            (window as unknown as { __sukrifyBlockBlobWorkers?: boolean }).__sukrifyBlockBlobWorkers
          ) {
            throw new DOMException("blocked in test", "NotSupportedError");
          }
          super(url, options);
        }
      } as unknown as typeof Worker;
    });

    await login(page);
    const patientId = await createPatient(page);
    await page.goto(`/en/profile/${patientId}/batch?mode=upload`);
    await page.evaluate(() => {
      const flags = window as unknown as {
        __sukrifyStallFileReader?: boolean;
        __sukrifyBlockBlobWorkers?: boolean;
      };
      flags.__sukrifyStallFileReader = true;
      flags.__sukrifyBlockBlobWorkers = true;
    });

    // The same small fixture twice: both crops stay under the decoder's direct
    // data-URL limit, so both rows hit the stalled FileReader path.
    await uploadPhotos(page, [
      "tests/fixtures/meter/518_09-29_07-46AM.jpg",
      "tests/fixtures/meter/518_09-29_07-46AM.jpg",
    ]);

    const elapsed = await waitForAllSettled(page, 2, TWO_ROWS_BUDGET_MS);
    expect(elapsed).toBeLessThan(TWO_ROWS_BUDGET_MS);
    const rows = await settledRows(page);
    for (const row of rows) {
      expect(row.error, row.text).toBe(true);
    }
    await expect(
      page.getByRole("button", { name: "Read image again" }).first(),
    ).toBeVisible();
    await expect(page.getByText(/Analyzing \d+ images?…/)).toHaveCount(0);
    });
  });

  test("rows restored from IndexedDB after reload are re-queued and settle", async ({ page }) => {
    await login(page);
    const patientId = await createPatient(page);
    await page.goto(`/en/profile/${patientId}/batch?mode=upload`);

    await uploadPhotos(page, fixtures(2));
    // Wait until the draft persistence debounce actually flushed to IndexedDB.
    await waitForDraftPersisted(page, patientId);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator('article[id^="draft-"]')).toHaveCount(2);

    const elapsed = await waitForAllSettled(page, 2, TWO_ROWS_BUDGET_MS);
    expect(elapsed).toBeLessThan(TWO_ROWS_BUDGET_MS);
  });

  test("camera capture settles", async ({ page }) => {
    await login(page);
    const patientId = await createPatient(page);
    await page.goto(`/en/profile/${patientId}/batch?mode=camera`);
    const capture = page.getByRole("button", { name: /^Capture/ });
    await expect(capture).toBeEnabled({ timeout: 30_000 });
    await capture.click();
    await expect(page.locator('article[id^="draft-"]')).toHaveCount(1, { timeout: 20_000 });
    const elapsed = await waitForAllSettled(page, 1, 60_000);
    expect(elapsed).toBeLessThan(45_000);
  });

  test("upgrade path: a service-worker-controlled profile still settles rows", async ({ page }) => {
    await login(page);
    const patientId = await createPatient(page);

    // First visit installs the current SW; a reload makes it control the page,
    // which is the state of a phone that upgraded from a previous revision.
    await page.goto(`/en/profile/${patientId}/batch?mode=upload`);
    await page.evaluate(async () => {
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(resolve, 15_000)),
      ]);
      if (!navigator.serviceWorker.controller) {
        await Promise.race([
          new Promise((resolve) => {
            navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
          }),
          new Promise((resolve) => setTimeout(resolve, 10_000)),
        ]);
      }
      // Warm the OCR assets into the revision cache like a returning user.
      await Promise.all(
        ["/ocr/seven-segment.worker.js", "/models/models.json"].map((url) =>
          fetch(url).catch(() => undefined),
        ),
      );
    });
    await page.reload({ waitUntil: "networkidle" });
    const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    expect(controlled).toBe(true);

    // With the SW controlling the page, gallery rows must still settle.
    await uploadPhotos(page, fixtures(2));
    const elapsed = await waitForAllSettled(page, 2, TWO_ROWS_BUDGET_MS);
    expect(elapsed).toBeLessThan(TWO_ROWS_BUDGET_MS);
  });
});
