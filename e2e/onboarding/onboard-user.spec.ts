import { test, expect } from "@playwright/test";
import {
  COMPLEMENTARY_HINT,
  DIAG_COMPLEMENTARY_ID,
  DIAG_PLAIN_ID,
  goToOnboardBookingStep,
  openOnboardUserModal,
} from "../fixtures/onboardUser";

test.describe("Onboard User complementary consultation (mocked API)", () => {
  test("keeps bio_ai when complementary package is selected and still allows onboard", async ({
    page,
  }) => {
    const state = await openOnboardUserModal(page);
    await goToOnboardBookingStep(page);

    const typeSelect = page.locator("select").filter({ has: page.getByRole("option", { name: "BioAI" }) });
    await expect(typeSelect).toHaveValue("bio_ai");

    const diagSelect = page
      .locator("select")
      .filter({ has: page.getByRole("option", { name: /Consult Panel/ }) });
    await diagSelect.selectOption(String(DIAG_COMPLEMENTARY_ID));

    await expect(page.getByText(COMPLEMENTARY_HINT)).toBeVisible();
    await expect(typeSelect).toHaveValue("bio_ai");

    await page.locator('input[type="date"]').fill("2026-10-20");
    await page.getByPlaceholder("e.g. 09:00").fill("09:00");
    await page.getByLabel("I consent to share my personal information").check();
    await page.getByRole("button", { name: "Onboard", exact: true }).click();

    await expect(page.getByText(/User onboarded successfully/i)).toBeVisible();
    expect(state.lastOnboardPayload?.engagement_type).toBe("bio_ai");
    expect(state.lastOnboardPayload?.diagnostic_package_id).toBe(DIAG_COMPLEMENTARY_ID);
  });

  test("keeps blood_test when complementary package is selected", async ({ page }) => {
    await openOnboardUserModal(page);
    await goToOnboardBookingStep(page);

    const typeSelect = page
      .locator("select")
      .filter({ has: page.getByRole("option", { name: "Blood Test" }) });
    await typeSelect.selectOption("blood_test");

    const diagSelect = page
      .locator("select")
      .filter({ has: page.getByRole("option", { name: /Consult Panel/ }) });
    await diagSelect.selectOption(String(DIAG_COMPLEMENTARY_ID));

    await expect(page.getByText(COMPLEMENTARY_HINT)).toBeVisible();
    await expect(typeSelect).toHaveValue("blood_test");
  });

  test("hides complementary hint for plain diagnostic package", async ({ page }) => {
    await openOnboardUserModal(page);
    await goToOnboardBookingStep(page);

    const diagSelect = page
      .locator("select")
      .filter({ has: page.getByRole("option", { name: /Plain Panel/ }) });
    await diagSelect.selectOption(String(DIAG_PLAIN_ID));

    await expect(page.getByText(COMPLEMENTARY_HINT)).toHaveCount(0);
  });
});
