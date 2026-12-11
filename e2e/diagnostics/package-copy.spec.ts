import type { Page, Route } from "@playwright/test";
import { test, expect, LIST_ROWS } from "../fixtures/diagnosticPackagesList";

const SOURCE = LIST_ROWS[0];
const COPY_ID = 9901;
const COPY_NAME = `${SOURCE.package_name} (Copy)`;

async function fulfillJson(route: Route, data: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(status >= 400 ? data : { data, meta: {} }),
  });
}

/** Registered after the list fixture, so these handlers take precedence. */
async function mockCopyApis(page: Page, opts: { fail?: boolean } = {}) {
  const duplicateBodies: unknown[] = [];

  await page.route(
    (url) => /\/diagnostic-packages\/\d+\/duplicate$/.test(url.pathname),
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      try {
        duplicateBodies.push(route.request().postDataJSON());
      } catch {
        duplicateBodies.push(null);
      }
      if (opts.fail) {
        // Same body shape as the backend's AppError handler.
        await fulfillJson(
          route,
          { success: false, error_code: "DIAGNOSTIC_PACKAGE_NOT_FOUND", message: "Package does not exist" },
          404
        );
        return;
      }
      await fulfillJson(
        route,
        {
          ...SOURCE,
          diagnostic_package_id: COPY_ID,
          package_name: COPY_NAME,
          status: "inactive",
          bookings_count: 0,
          price: null,
          original_price: null,
          min_price: null,
          package_image: null,
          package_group_id: 9902,
          is_default_for_group: true,
        },
        201
      );
    }
  );

  // The edit page needs expert types as a list (the list fixture's catch-all returns {}).
  await page.route(
    (url) => url.pathname.endsWith("/expert-types"),
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await fulfillJson(route, [
        { id: 1, type_key: "doctor", type: "Doctor", is_active: true },
        { id: 2, type_key: "nutritionist", type: "Nutritionist", is_active: true },
      ]);
    }
  );

  await page.route(
    (url) => new RegExp(`/diagnostic-packages/${COPY_ID}$`).test(url.pathname),
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await fulfillJson(route, {
        ...SOURCE,
        diagnostic_package_id: COPY_ID,
        package_name: COPY_NAME,
        status: "inactive",
        bookings_count: 0,
        price: null,
        package_image: null,
        package_group_id: 9902,
        package_group: { healthians: COPY_ID },
        about_text: "About text",
        health_areas_covered: "Heart, Liver",
        reasons: [],
        samples: [],
        preparations: [],
        same_packages: [],
        complementary_consultation: {},
      });
    }
  );

  return { duplicateBodies };
}

function actionsFor(page: Page) {
  return page.getByTestId(`diag-packages-actions-${SOURCE.package_group_id}`);
}

test.describe("Diagnostic packages: Copy package", () => {
  test("Copy icon sits between Edit and Delete, icon only", async ({ page }) => {
    await page.goto("/diagnostics/packages");
    const actions = actionsFor(page);
    await expect(actions).toBeVisible();

    const copy = actions.getByTestId("diag-packages-action-duplicate");
    await expect(copy).toBeVisible();
    await expect(copy).toHaveAttribute("aria-label", "Copy");
    await expect(copy).toHaveAttribute("title", "Copy");
    await expect(copy).not.toContainText("Copy");
    await expect(copy.locator("svg.lucide-copy")).toBeVisible();

    const order = await actions
      .locator("button")
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("data-testid")));
    expect(order).toEqual([
      "diag-packages-action-view",
      "diag-packages-action-edit",
      "diag-packages-action-duplicate",
      "diag-packages-action-delete",
    ]);
  });

  test("Copy opens a confirm popup with providers; Cancel closes it without copying", async ({ page }) => {
    const { duplicateBodies } = await mockCopyApis(page);
    await page.goto("/diagnostics/packages");

    await actionsFor(page).getByTestId("diag-packages-action-duplicate").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Copy package" })).toBeVisible();
    await expect(dialog).toContainText(SOURCE.package_name);
    await expect(dialog).toContainText(COPY_NAME);
    await expect(dialog).toContainText("Inactive");
    await expect(dialog.getByTestId("diag-packages-copy-providers")).toBeVisible();
    await expect(dialog.getByTestId("diag-packages-copy-provider-Healthians")).toBeVisible();
    await expect(dialog.getByTestId("diag-packages-copy-provider-orange_health")).toBeVisible();
    await expect(dialog.getByTestId("diag-packages-copy-provider-redcliffe")).toBeVisible();

    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/diagnostics\/packages$/);
    expect(duplicateBodies).toHaveLength(0);
  });

  test("Confirm copies with selected providers and opens the copy's edit page", async ({ page }) => {
    const { duplicateBodies } = await mockCopyApis(page);
    await page.goto("/diagnostics/packages");

    await actionsFor(page).getByTestId("diag-packages-action-duplicate").click();
    const dialog = page.getByRole("dialog");
    // Ensure Redcliffe is also selected so body has multiple providers when source is Healthians.
    const redcliffe = dialog.getByTestId("diag-packages-copy-provider-redcliffe");
    if (!(await redcliffe.isChecked())) {
      await redcliffe.check();
    }

    const duplicateRequest = page.waitForRequest(
      (req) => req.method() === "POST" && req.url().includes("/duplicate")
    );
    await page.getByTestId("diag-packages-copy-confirm-button").click();
    const req = await duplicateRequest;

    expect(new URL(req.url()).pathname).toMatch(
      new RegExp(`/diagnostic-packages/${SOURCE.diagnostic_package_id}/duplicate$`)
    );
    const body = req.postDataJSON() as { providers?: string[] };
    expect(body.providers).toEqual(expect.arrayContaining(["redcliffe"]));
    expect(body.providers?.length).toBeGreaterThanOrEqual(1);
    // Must use the dedicated duplicate endpoint, not the create-with-same-test-groups flow.
    expect(JSON.stringify(body)).not.toContain("copy_test_groups_from_package_id");
    expect(duplicateBodies).toHaveLength(1);

    await expect(page).toHaveURL(new RegExp(`/diagnostics/packages/${COPY_ID}/edit$`));
    await expect(page.getByTestId("diag-package-form-fields")).toBeVisible();
    // Package name is the first text input in the form.
    await expect(
      page.getByTestId("diag-package-form-fields").locator('input[type="text"]').first()
    ).toHaveValue(COPY_NAME);
  });

  test("Copy is disabled until at least one provider is selected", async ({ page }) => {
    await mockCopyApis(page);
    await page.goto("/diagnostics/packages");

    await actionsFor(page).getByTestId("diag-packages-action-duplicate").click();
    const dialog = page.getByRole("dialog");
    // Uncheck every provider.
    for (const value of ["Healthians", "orange_health", "redcliffe"]) {
      const box = dialog.getByTestId(`diag-packages-copy-provider-${value}`);
      if (await box.isChecked()) {
        await box.uncheck();
      }
    }
    await expect(page.getByTestId("diag-packages-copy-confirm-button")).toBeDisabled();
    await expect(dialog).toContainText("Select at least one provider");
  });

  test("Copy failure shows the error in the popup and stays on the list", async ({ page }) => {
    await mockCopyApis(page, { fail: true });
    await page.goto("/diagnostics/packages");

    await actionsFor(page).getByTestId("diag-packages-action-duplicate").click();
    await page.getByTestId("diag-packages-copy-confirm-button").click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Package does not exist");
    await expect(dialog.getByTestId("diag-packages-copy-confirm-button")).toBeEnabled();
    await expect(page).toHaveURL(/\/diagnostics\/packages$/);
  });
});
