import { expect, test, type Page } from "@playwright/test";

interface SeedReading {
  value: number;
  special?: "HI" | "LO" | null;
  daysAgo: number;
}

function snapshot(readings: SeedReading[]) {
  const now = Date.now();
  const patientId = "lp_gmi_test";
  return {
    version: 1,
    patients: [
      {
        id: patientId,
        fullName: "GMI Patient",
        displayName: "G. Patient",
        birthYear: null,
        diabetesType: null,
        preferredUnit: "mg/dL",
        timezone: "Africa/Cairo",
        dateFormat: "MD",
        isPublic: false,
        contributionsEnabled: false,
        contributionCode: null,
        insulinTypes: [],
        readings: readings.map((reading, index) => ({
          id: `r${index}`,
          patientId,
          value: reading.value,
          special: reading.special ?? null,
          measuredAt: new Date(now - reading.daysAgo * 86_400_000).toISOString(),
          context: null,
          note: null,
          source: "manual",
          externalStatus: null,
          addedById: null,
          addedByName: null,
          insulinDoses: [],
          createdAt: new Date(now).toISOString(),
          updatedAt: new Date(now).toISOString(),
        })),
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
      },
    ],
  };
}

async function openProfile(page: Page, readings: SeedReading[]) {
  const raw = JSON.stringify(snapshot(readings));
  await page.addInitScript((payload) => {
    window.localStorage.setItem("sukrify.local.v1", payload);
  }, raw);
  await page.goto("/en/profile/lp_gmi_test", { waitUntil: "networkidle" });
  await expect(page.getByText("Estimated HbA1c (GMI)").first()).toBeVisible({
    timeout: 15_000,
  });
}

const twentyDays = Array.from({ length: 20 }, (_, index) => ({
  value: 120,
  daysAgo: index,
}));

test.describe("Estimated HbA1c (GMI) rules", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("shows the estimate with enough data, the disclaimer, and HI exclusions", async ({
    page,
  }) => {
    await openProfile(page, [
      ...twentyDays,
      { value: 600, special: "HI", daysAgo: 10 },
    ]);

    const section = page
      .locator("div.rounded-2xl")
      .filter({ hasText: "Estimated HbA1c (GMI)" })
      .first();
    await expect(section).toBeVisible();
    await expect(section.getByText("From meter readings", { exact: false })).toBeVisible();
    await expect(
      section.getByText("It is not a lab result, not a diagnosis", { exact: false }),
    ).toBeVisible();
    await expect(section.getByText("1 HI reading not included")).toBeVisible();
    await expect(section.getByText("Not enough readings to estimate")).toHaveCount(0);
  });

  test("shows no estimate when there is not enough data", async ({ page }) => {
    await openProfile(page, twentyDays.slice(0, 5));

    const section = page
      .locator("div.rounded-2xl")
      .filter({ hasText: "Estimated HbA1c (GMI)" })
      .first();
    await expect(section.getByText("Not enough readings to estimate")).toBeVisible();
    await expect(section.getByText("Needs at least 14 readings across 14 days.")).toBeVisible();
    // The disclaimer stays visible even when no estimate is shown.
    await expect(
      section.getByText("It is not a lab result, not a diagnosis", { exact: false }),
    ).toBeVisible();
  });
});
