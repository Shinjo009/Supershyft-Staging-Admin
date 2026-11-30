import { test, expect, getLastPackageCreateBody } from "../fixtures/diagnosticPackageCreateForm";

test.describe("Diagnostic package create — custom for user", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/diagnostics/packages/new");
    await expect(page.getByTestId("diag-package-form-fields")).toBeVisible();
  });

  test("defaults to SuperShyft package without user picker", async ({ page }) => {
    await expect(page.getByTestId("diag-package-form-package-type")).toBeVisible();
    await expect(page.getByLabel("SuperShyft package")).toBeChecked();
    await expect(page.getByText("Package owner")).toHaveCount(0);
  });

  test("custom option shows user search", async ({ page }) => {
    await page.getByLabel("Custom package for a user").check();
    await expect(page.getByText("Package owner")).toBeVisible();
  });

  test("submitting custom without user shows validation error", async ({ page }) => {
    await page.getByLabel("Custom package for a user").check();
    const basic = page.getByTestId("diag-package-form-section-basic");
    await basic.getByRole("textbox").first().fill("Nigel Custom");
    await page.getByRole("button", { name: "Create package" }).click();
    await expect(page.getByText("Select a user for this custom package.")).toBeVisible();
  });

  test("submitting custom with user sends owner_user_id", async ({ page }) => {
    await page.getByLabel("Custom package for a user").check();
    await page.getByPlaceholder("Search by name, phone, or email…").fill("Nigel");
    await page.getByText("Nigel Nunes").first().click();
    const basic = page.getByTestId("diag-package-form-section-basic");
    await basic.getByRole("textbox").first().fill("Nigel Custom Pkg");
    await page.getByRole("button", { name: "Create package" }).click();
    await expect(page).toHaveURL(/\/diagnostics\/packages\/55001/);
    const body = getLastPackageCreateBody();
    expect(body?.custom).toBe(true);
    expect(body?.owner_user_id).toBe(88001);
  });
});