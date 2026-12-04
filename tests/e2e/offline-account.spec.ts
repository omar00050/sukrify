import { expect, test, type Page } from "@playwright/test";

const API_BLOCK = "**/api/patients**";

async function signUpAndLogin(page: Page) {
  const email = `offline-${Date.now()}@example.com`;
  const password = "OfflineTest!2026";
  const signup = await page.request.post("/api/auth/signup", {
    data: { name: "Offline Tester", email, password },
  });
  expect(signup.status()).toBe(201);
  await page.goto("/en/login");
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard/);
}

async function createAccountPatient(page: Page): Promise<string> {
  await page.getByRole("button", { name: "New patient profile" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name").fill("Offline Patient");
  await dialog.getByLabel("Public display name").fill("O. Patient");
  await dialog.getByRole("button", { name: "Create profile" }).click();
  await expect(page).toHaveURL(/\/en\/profile\//);
  return new URL(page.url()).pathname.split("/").pop() ?? "";
}

async function addReading(page: Page, value: number) {
  await page
    .getByRole("button", { name: "Add reading" })
    .filter({ visible: true })
    .first()
    .click();
  const dialog = page
    .getByRole("dialog")
    .filter({ has: page.locator("h2", { hasText: "Add reading" }) });
  await dialog.locator("#reading-value").fill(String(value));
  await dialog.getByRole("button", { name: "Save reading" }).click();
  await expect(dialog).toBeHidden();
}

async function serverReadings(page: Page, patientId: string) {
  return page.evaluate(async (id) => {
    const response = await fetch(`/api/patients/${id}`, { cache: "no-store" });
    const data = (await response.json()) as {
      patient: { readings: Array<{ value: number; note: string | null; id: string }> };
    };
    return data.patient.readings;
  }, patientId);
}

async function syncNow(page: Page) {
  const retry = page.getByRole("button", { name: "Retry now" });
  if ((await retry.count()) > 0) {
    await retry.click({ timeout: 2_000 }).catch(() => undefined);
  }
}

test.describe("account mode offline outbox", () => {
  test.setTimeout(180_000);
  test.use({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "accept-language": "en-US" } });

  test("saves offline, survives reload, syncs exactly once, and syncs edits/deletes", async ({
    page,
  }) => {
    await signUpAndLogin(page);
    const patientId = await createAccountPatient(page);

    // Warm the offline cache with a synced reading.
    await addReading(page, 141);
    await expect
      .poll(async () => (await serverReadings(page, patientId)).filter((r) => r.value === 141).length)
      .toBe(1);

    // Offline (data APIs unreachable): the save is queued and badged.
    await page.route(API_BLOCK, (route) => route.abort("internetdisconnected"));
    await addReading(page, 155);
    await expect(
      page.getByText("Saved on this device, will upload when online.").first(),
    ).toBeVisible();
    await expect(page.getByText("Waiting to upload").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry now" })).toBeVisible();

    // Reload offline: cached data + pending row survive.
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText(/Offline · last updated/)).toBeVisible();
    await expect(page.getByText("Waiting to upload").first()).toBeVisible();
    await expect(page.getByText("155", { exact: false }).first()).toBeVisible();

    // Back online: retry uploads exactly once.
    await page.unroute(API_BLOCK);
    await syncNow(page);
    await expect
      .poll(async () => (await serverReadings(page, patientId)).filter((r) => r.value === 155).length)
      .toBe(1);
    await expect
      .poll(async () => page.getByText("Waiting to upload").count())
      .toBe(0);

    // Lost response: the client saw a network failure while the server stored
    // the row. The outbox retry carries the same client id and must replay it.
    await page.route("**/api/patients/*/readings", (route) => route.abort("failed"));
    await addReading(page, 162);
    await expect(page.getByText("Waiting to upload").first()).toBeVisible();
    const lostItem = await page.evaluate(
      () =>
        new Promise<{
          clientId: string;
          input: Record<string, unknown>;
        } | null>((resolve) => {
          const request = indexedDB.open("sukrify-offline");
          request.onsuccess = () => {
            const db = request.result;
            const all = db.transaction("outbox", "readonly").objectStore("outbox").getAll();
            all.onsuccess = () => {
              const item = (all.result as Array<{
                operation: { kind: string; clientId?: string; input?: { value?: number } };
              }>).find(
                (entry) =>
                  entry.operation.kind === "reading:create" &&
                  entry.operation.input?.value === 162,
              );
              resolve(
                item
                  ? {
                      clientId: item.operation.clientId as string,
                      input: item.operation.input as Record<string, unknown>,
                    }
                  : null,
              );
            };
          };
        }),
    );
    expect(lostItem).not.toBeNull();
    const lost = await page.request.post(`/api/patients/${patientId}/readings`, {
      data: { readings: [{ ...lostItem!.input, clientId: lostItem!.clientId }] },
    });
    expect(lost.status()).toBe(201);
    await page.unroute("**/api/patients/*/readings");
    await syncNow(page);
    await expect
      .poll(async () => (await serverReadings(page, patientId)).filter((r) => r.value === 162).length)
      .toBe(1);

    // Offline edit: the reload shows the edited value, the sync updates the row.
    await page.route(API_BLOCK, (route) => route.abort("internetdisconnected"));
    const rowMenus = page.getByRole("button", { name: "Actions" });
    await expect.poll(async () => rowMenus.count()).toBeGreaterThanOrEqual(4);
    await rowMenus.last().click();
    await page.getByRole("menuitem", { name: "Edit reading" }).click();
    const editDialog = page.getByRole("dialog").filter({ has: page.locator("#reading-value") });
    await editDialog.locator("#reading-value").fill("143");
    await editDialog.getByRole("button", { name: "Save changes" }).click();
    await expect(editDialog).toBeHidden();
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("143", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("Waiting to upload").first()).toBeVisible();
    await page.unroute(API_BLOCK);
    await syncNow(page);
    await expect
      .poll(async () => (await serverReadings(page, patientId)).filter((r) => r.value === 143).length)
      .toBe(1);
    expect((await serverReadings(page, patientId)).some((r) => r.value === 141)).toBe(false);

    // Offline delete: gone after reload, gone on the server after sync.
    await page.route(API_BLOCK, (route) => route.abort("internetdisconnected"));
    await expect.poll(async () => page.getByRole("button", { name: "Actions" }).count()).toBeGreaterThanOrEqual(4);
    await page.getByRole("button", { name: "Actions" }).last().click();
    await page.getByRole("menuitem", { name: "Delete reading" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByText("143", { exact: false })).toHaveCount(0);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("143", { exact: false })).toHaveCount(0);
    await page.unroute(API_BLOCK);
    await syncNow(page);
    await expect
      .poll(async () => (await serverReadings(page, patientId)).some((r) => r.value === 143))
      .toBe(false);

    // Chunked batch resubmission is idempotent (server-side client ids).
    const note = `chunk-${Date.now()}`;
    const counts = await page.evaluate(
      async ({ id, note }) => {
        const makeInputs = () =>
          Array.from({ length: 120 }, (_, index) => ({
            clientId: crypto.randomUUID(),
            value: 100 + (index % 50),
            measuredAt: new Date(Date.now() - index * 60_000).toISOString(),
            context: null,
            note,
            source: "manual",
            insulinDoses: [],
          }));
        const inputs = makeInputs();
        const chunks = [inputs.slice(0, 100), inputs.slice(100)];
        const send = async (chunk: unknown[]) => {
          const response = await fetch(`/api/patients/${id}/readings`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ readings: chunk }),
          });
          if (!response.ok) throw new Error(`chunk failed: ${response.status}`);
        };
        for (const chunk of chunks) await send(chunk);
        // Resend both chunks, like a client retrying after a lost response.
        for (const chunk of chunks) await send(chunk);
        const response = await fetch(`/api/patients/${id}`, { cache: "no-store" });
        const data = (await response.json()) as {
          patient: { readings: Array<{ note: string | null }> };
        };
        return data.patient.readings.filter((reading) => reading.note === note).length;
      },
      { id: patientId, note },
    );
    expect(counts).toBe(120);
  });
});

test.describe("batch drafts survive reload", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("a manual batch row is restored after reload", async ({ page }) => {
    await page.goto("/en/dashboard", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New patient profile" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Full name").fill("Batch Patient");
    await dialog.getByLabel("Public display name").fill("B. Patient");
    await dialog.getByRole("button", { name: "Create profile" }).click();
    await expect(page).toHaveURL(/\/en\/profile\//);

    await page.getByRole("link", { name: "Batch entry" }).filter({ visible: true }).first().click();
    await page.getByRole("tab", { name: "Manual" }).click();
    await page.getByRole("button", { name: "Add manual row" }).click();
    const valueInput = page.locator('[id^="draft-value-"]').first();
    await valueInput.fill("123");
    await expect(valueInput).toHaveValue("123");
    await page.waitForTimeout(900); // let the IndexedDB debounce flush

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator('[id^="draft-value-"]').first()).toHaveValue("123");
  });
});
