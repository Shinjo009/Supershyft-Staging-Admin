import { test, expect } from "@playwright/test";
import { loginAsEmployee } from "../helpers/adminLogin";

const hasStagingPhone = Boolean(process.env.E2E_ADMIN_PHONE?.trim());

test.describe("Notification service form page", () => {
  test.skip(!hasStagingPhone, "Set E2E_ADMIN_PHONE for live staging smoke.");

  test.beforeEach(async ({ page }) => {
    await loginAsEmployee(page);
  });

  test("HTML preview shows device toolbar", async ({ page }) => {
    await page.goto("/notifications/services/new");
    await page.locator("select").first().selectOption("email");
    await page.getByRole("button", { name: "HTML" }).click();
    await page.locator("textarea").filter({ hasText: "" }).last().fill("<p>Hello preview</p>");
    await page.getByRole("button", { name: "Preview HTML" }).click();
    await expect(page.getByRole("button", { name: "Desktop" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tablet" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mobile" })).toBeVisible();
  });
});
