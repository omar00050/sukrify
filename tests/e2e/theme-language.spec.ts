import { expect, test, type Page } from "@playwright/test";

async function currentLanguage(page: Page): Promise<string> {
  return page.evaluate(() => document.documentElement.lang);
}

async function isDark(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.classList.contains("dark"));
}

async function storedTheme(page: Page): Promise<string | null> {
  return page.evaluate(() => localStorage.getItem("theme"));
}

async function switchLanguage(page: Page, scope: "header" | "footer") {
  const before = await currentLanguage(page);
  const switcher = page.locator(`${scope} button:has(svg.lucide-languages)`).first();
  await switcher.scrollIntoViewIfNeeded();
  await switcher.click();
  await expect.poll(() => currentLanguage(page)).not.toBe(before);
}

test.describe("theme persistence across language switches", () => {
  test("dark survives header and footer switches, reload, and ?lang", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });

    await page.locator("header button:has(svg.lucide-moon)").first().click();
    await expect.poll(() => storedTheme(page)).toBe("dark");
    await expect.poll(() => isDark(page)).toBe(true);

    await switchLanguage(page, "header");
    await expect.poll(() => isDark(page)).toBe(true);
    await expect.poll(() => storedTheme(page)).toBe("dark");

    await switchLanguage(page, "footer");
    await expect.poll(() => isDark(page)).toBe(true);
    await expect.poll(() => storedTheme(page)).toBe("dark");

    await page.reload({ waitUntil: "domcontentloaded" });
    expect(await isDark(page)).toBe(true);
    await page.waitForLoadState("networkidle");
    await expect.poll(() => isDark(page)).toBe(true);

    await page.goto("/en", { waitUntil: "domcontentloaded" });
    await expect.poll(() => currentLanguage(page)).toBe("en");
    expect(await isDark(page)).toBe(true);
    await page.waitForLoadState("networkidle");
    await expect.poll(() => isDark(page)).toBe(true);
    await expect.poll(() => storedTheme(page)).toBe("dark");
  });

  test("light survives a language switch", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });

    await page.locator("header button:has(svg.lucide-moon)").first().click();
    await expect.poll(() => storedTheme(page)).toBe("dark");
    await page.locator("header button:has(svg.lucide-sun)").first().click();
    await expect.poll(() => storedTheme(page)).toBe("light");
    await expect.poll(() => isDark(page)).toBe(false);

    await switchLanguage(page, "header");
    await expect.poll(() => isDark(page)).toBe(false);
    await expect.poll(() => storedTheme(page)).toBe("light");
  });

  test("system survives a language switch", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await page.evaluate(() => localStorage.setItem("theme", "system"));
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload({ waitUntil: "networkidle" });
    await expect.poll(() => isDark(page)).toBe(true);

    await switchLanguage(page, "header");
    await expect.poll(() => isDark(page)).toBe(true);
    await expect.poll(() => storedTheme(page)).toBe("system");
  });
});
