import { devices, expect, test, type Locator, type Page } from "@playwright/test";

function deviceUse(name: keyof typeof devices) {
  const { defaultBrowserType, ...rest } = devices[name];
  void defaultBrowserType;
  return rest;
}

const ANDROID = deviceUse("Pixel 7");
const IOS = deviceUse("iPhone 13");

// Browser-level options must live at file scope, not inside a describe group.
test.use({
  permissions: ["camera"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

function shown(locator: Locator): Locator {
  return locator.filter({ visible: true }).first();
}

async function pressBack(page: Page) {
  await page.evaluate(() => window.history.back());
  await page.waitForTimeout(400);
}

async function leaveCameraViaBack(page: Page) {
  await pressBack(page);
  // A real-looking meter in the fake stream may auto-capture a draft, which
  // turns the first Back into the unsaved-drafts prompt.
  const discard = page
    .getByRole("dialog")
    .filter({ has: page.locator("h2", { hasText: "Discard changes?" }) });
  if ((await discard.count()) > 0) {
    await discard.getByRole("button", { name: "Discard", exact: true }).click();
  }
  await expect(page).toHaveURL(/\/profile\//);
}

async function openDashboard(page: Page) {
  await page.goto("/en", { waitUntil: "domcontentloaded" });
  await page.goto("/en/dashboard", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Your profiles" })).toBeVisible();
}

async function createProfileAndOpen(page: Page) {
  await openDashboard(page);
  await page.getByRole("button", { name: "New patient profile" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "New patient profile" })).toBeVisible();
  await dialog.getByLabel("Full name").fill("Sara Test");
  await dialog.getByLabel("Public display name").fill("S. Test");
  await dialog.getByRole("button", { name: "Create profile" }).click();
  await expect(page).toHaveURL(/\/profile\//);
  await expect(shown(page.getByRole("button", { name: "Add reading" }))).toBeVisible();
}

function dialogByTitle(page: Page, title: string): Locator {
  // Radix marks parent dialogs aria-hidden while a nested dialog is open, so
  // role locators cannot see them; match the DOM instead.
  return page.locator('[role="dialog"]').filter({ has: page.locator("h2", { hasText: title }) });
}

function readingDialog(page: Page): Locator {
  return dialogByTitle(page, "Add reading");
}

async function openReadingDialog(page: Page): Promise<Locator> {
  await shown(page.getByRole("button", { name: "Add reading" })).click();
  const dialog = readingDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

function discardDialog(page: Page): Locator {
  return dialogByTitle(page, "Discard changes?");
}

test.describe("back button closes overlays", () => {
  test.use({ ...ANDROID });

  test("Back closes a dialog, keeps the page, and normal Back still navigates", async ({
    page,
  }) => {
    await openDashboard(page);
    await page.getByRole("button", { name: "New patient profile" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "New patient profile" })).toBeVisible();
    const url = page.url();

    await pressBack(page);

    await expect(dialog).toBeHidden();
    expect(page.url()).toBe(url);
    await expect(page.getByRole("heading", { name: "Your profiles" })).toBeVisible();

    await pressBack(page);
    await expect.poll(() => new URL(page.url()).pathname).toBe("/en");
  });

  test("Back closes only the top nested overlay (select, then dialog)", async ({ page }) => {
    await createProfileAndOpen(page);
    const profileUrl = page.url();

    const settingsDialog = dialogByTitle(page, "Patient settings");
    const formDialog = dialogByTitle(page, "Patient details");

    await shown(page.getByRole("button", { name: "Actions" })).click();
    await page.getByRole("menuitem", { name: "Patient settings" }).click();
    await expect(settingsDialog).toBeVisible();

    await settingsDialog.getByRole("button", { name: "Edit" }).click();
    await expect(formDialog).toBeVisible();

    await formDialog.locator("#patient-unit").click();
    await expect(page.getByRole("listbox")).toBeVisible();

    await pressBack(page);
    await expect(page.getByRole("listbox")).toBeHidden();
    await expect(formDialog).toBeVisible();
    await expect(settingsDialog).toBeVisible();
    expect(page.url()).toBe(profileUrl);

    await pressBack(page);
    await expect(formDialog).toBeHidden();
    await expect(settingsDialog).toBeVisible();
    expect(page.url()).toBe(profileUrl);

    await pressBack(page);
    await expect(settingsDialog).toBeHidden();
    expect(page.url()).toBe(profileUrl);
  });

  test("Back with unsaved input asks to confirm, then discard navigates normally", async ({
    page,
  }) => {
    await createProfileAndOpen(page);
    const profileUrl = page.url();

    const dialog = await openReadingDialog(page);
    await dialog.locator("#reading-value").fill("120");
    await pressBack(page);

    const confirm = discardDialog(page);
    await expect(confirm).toBeVisible();
    await expect(dialog).toBeVisible();
    expect(page.url()).toBe(profileUrl);

    await confirm.getByRole("button", { name: "Keep editing" }).click();
    await expect(confirm).toBeHidden();
    await expect(dialog).toBeVisible();

    await pressBack(page);
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Discard", exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(page.url()).toBe(profileUrl);

    await pressBack(page);
    await expect.poll(() => new URL(page.url()).pathname).toBe("/en/dashboard");
  });

  test("normal close removes the history entry without navigating", async ({ page }) => {
    await createProfileAndOpen(page);
    const profileUrl = page.url();

    const dialog = await openReadingDialog(page);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    expect(page.url()).toBe(profileUrl);

    await pressBack(page);
    await expect.poll(() => new URL(page.url()).pathname).toBe("/en/dashboard");
  });

  test("Back closes an open menu without leaving the page", async ({ page }) => {
    await createProfileAndOpen(page);
    const profileUrl = page.url();

    await shown(page.getByRole("button", { name: "Actions" })).click();
    await expect(page.getByRole("menuitem", { name: "Patient settings" })).toBeVisible();

    await pressBack(page);

    await expect(page.getByRole("menuitem", { name: "Patient settings" })).toBeHidden();
    expect(page.url()).toBe(profileUrl);
    await expect(shown(page.getByRole("button", { name: "Add reading" }))).toBeVisible();
  });

  test("menu link navigation completes and Back returns to the page", async ({ page }) => {
    await createProfileAndOpen(page);
    const profilePath = new URL(page.url()).pathname;

    await shown(page.getByRole("button", { name: "Actions" })).click();
    await page.getByRole("menuitem", { name: "Scan meter" }).click();
    await expect(page).toHaveURL(/\/batch/);

    await pressBack(page);
    const discard = page
      .getByRole("dialog")
      .filter({ has: page.locator("h2", { hasText: "Discard changes?" }) });
    if ((await discard.count()) > 0) {
      await discard.getByRole("button", { name: "Discard", exact: true }).click();
    }
    await expect.poll(() => new URL(page.url()).pathname).toBe(profilePath);
  });

  test("batch drafts guard Back with the discard confirmation", async ({ page }) => {
    await createProfileAndOpen(page);
    const profilePath = new URL(page.url()).pathname;

    await shown(page.getByRole("link", { name: "Batch entry" })).click();
    await expect(page).toHaveURL(/\/batch/);
    await page.getByRole("tab", { name: "Manual" }).click();
    await page.getByRole("button", { name: "Add manual row" }).click();
    await expect(page.getByRole("heading", { name: "Rows to review" })).toBeVisible();

    const confirm = discardDialog(page);
    await pressBack(page);
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Keep editing" }).click();
    await expect(confirm).toBeHidden();
    await expect(page).toHaveURL(/\/batch/);

    await pressBack(page);
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Discard", exact: true }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(profilePath);
  });
});

test.describe("camera screen", () => {
  test.use({ ...ANDROID });

  test("Back leaves the camera screen and releases the stream", async ({ page }) => {
    await createProfileAndOpen(page);
    await shown(page.getByRole("link", { name: "Batch entry" })).click();
    await expect(page).toHaveURL(/\/batch/);

    const video = page.locator("video");
    await expect(video).toBeAttached({ timeout: 20_000 });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const element = document.querySelector("video");
            const stream = element?.srcObject as MediaStream | null;
            return stream?.getVideoTracks()[0]?.readyState ?? null;
          }),
        { timeout: 20_000 },
      )
      .toBe("live");
    await page.evaluate(() => {
      const element = document.querySelector("video");
      const stream = element?.srcObject as MediaStream | null;
      (window as unknown as Record<string, unknown>).__sukrifyTrack =
        stream?.getVideoTracks()[0] ?? null;
    });

    await leaveCameraViaBack(page);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              (window as unknown as Record<string, unknown>)
                .__sukrifyTrack as MediaStreamTrack | null
            )?.readyState ?? null,
        ),
      )
      .toBe("ended");
  });
});

test.describe("keyboard-safe dialogs (Android resizes-content)", () => {
  test.use({ ...ANDROID });

  test("dialog and focused field stay above a shrunken viewport", async ({ page }) => {
    await createProfileAndOpen(page);
    const metaContent = await page
      .locator('meta[name="viewport"]')
      .getAttribute("content");
    expect(metaContent).toContain("interactive-widget=resizes-content");
    const dialog = await openReadingDialog(page);
    await dialog.locator("#reading-value").click();
    await expect(dialog.locator("#reading-value")).toBeFocused();

    await page.setViewportSize({ width: ANDROID.viewport.width, height: 480 });
    await page.waitForTimeout(500);

    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(481);

    const field = await dialog.locator("#reading-value").boundingBox();
    expect(field).not.toBeNull();
    expect(field!.y).toBeGreaterThanOrEqual(0);
    expect(field!.y + field!.height).toBeLessThanOrEqual(481);
  });
});

test.describe("keyboard-safe dialogs (iOS visual viewport fallback)", () => {
  test.use({ ...IOS });

  test.beforeEach(async ({ page }) => {
    // Chrome does not shrink the visual viewport without a real keyboard, so
    // simulate iOS Safari's behaviour behind the same API.
    await page.addInitScript(() => {
      const viewport = new EventTarget() as EventTarget & Record<string, unknown>;
      let height = -1;
      Object.defineProperties(viewport, {
        height: { get: () => (height < 0 ? window.innerHeight : height), configurable: true },
        width: { get: () => 390, configurable: true },
        offsetTop: { get: () => 0, configurable: true },
        offsetLeft: { get: () => 0, configurable: true },
        pageTop: { get: () => 0, configurable: true },
        pageLeft: { get: () => 0, configurable: true },
        scale: { get: () => 1, configurable: true },
      });
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        get: () => viewport,
      });
      (window as unknown as Record<string, unknown>).__setFakeKeyboard = (open: boolean) => {
        height = open ? window.innerHeight - 336 : window.innerHeight;
        viewport.dispatchEvent(new Event("resize"));
      };
    });
  });

  test("dialog lifts above the keyboard using the visual viewport inset", async ({ page }) => {
    await createProfileAndOpen(page);
    const dialog = await openReadingDialog(page);
    await dialog.locator("#reading-value").click();
    await expect(dialog.locator("#reading-value")).toBeFocused();
    const layoutHeight = await page.evaluate(() => window.innerHeight);
    const visibleHeight = layoutHeight - 336;

    await page.evaluate(() => {
      (window as unknown as { __setFakeKeyboard: (open: boolean) => void }).__setFakeKeyboard(
        true,
      );
    });
    await page.waitForTimeout(600);

    const inset = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--sukrify-kb-inset").trim(),
    );
    expect(inset).toBe("336px");

    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(visibleHeight + 1);

    const field = await dialog.locator("#reading-value").boundingBox();
    expect(field).not.toBeNull();
    expect(field!.y).toBeGreaterThanOrEqual(0);
    expect(field!.y + field!.height).toBeLessThanOrEqual(visibleHeight + 1);
  });
});
