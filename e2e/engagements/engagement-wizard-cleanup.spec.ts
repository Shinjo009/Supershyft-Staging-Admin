import { test, expect, type Page } from "@playwright/test";
import { seedAdminSession } from "../fixtures/auth";

const ENGAGEMENT_CODE = "WIZCLN01";
const ENGAGEMENT_ID = 92001;

async function mockEditWizard(page: Page, provider: "healthians" | "orange_health") {
  const pkgId = provider === "healthians" ? 10 : 11;
  await seedAdminSession(page);

  await page.route("**/*", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (method === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }

    if (url.includes("/employees/auth/me")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { employee_id: 1, name: "E2E", role: "admin", permissions: null, pending_task_count: 0 },
        }),
      });
      return;
    }

    if (url.includes("/engagements/form-bootstrap")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            engagement_types: [{ id: 1, code: "blood_test", name: "Blood test", is_active: true }],
            organizations: [{ organization_id: 8, name: "Org 8" }],
            assessment_packages: [],
            diagnostic_packages: [
              {
                diagnostic_package_id: pkgId,
                package_name: provider === "healthians" ? "Healthians pkg" : "Orange pkg",
                diagnostic_provider: provider,
                external_package_code: "EXT1",
              },
            ],
            notification_services: [],
            expert_types: [],
          },
        }),
      });
      return;
    }

    if (url.includes("/engagement-types")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: [{ id: 1, code: "blood_test", display_name: "Blood test", is_active: true }] }),
      });
      return;
    }

    if (url.includes("/diagnostic-packages/groups")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [
            {
              diagnostic_package_id: pkgId,
              package_group_id: 50,
              package_name: provider === "healthians" ? "Healthians pkg" : "Orange pkg",
              diagnostic_provider: provider,
              package_group: { [provider]: { package_id: pkgId } },
              gender_suitability: "both",
            },
          ],
        }),
      });
      return;
    }

    if (url.includes("/custom-package-options")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: { eligible: false, groups: [], diagnostic_packages: [] } }),
      });
      return;
    }

    if (url.includes(`/engagements/by-code/${ENGAGEMENT_CODE}`)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            engagement_id: ENGAGEMENT_ID,
            engagement_code: ENGAGEMENT_CODE,
            engagement_name: "Wizard Clean",
            organization_id: 8,
            engagement_type: 1,
            start_date: "2026-06-01",
            end_date: "2026-06-30",
            slot_duration: 60,
            blood_collection_type: "home_collection",
            payment_type: "paid_by_patient",
            diagnostic_package_id: pkgId,
            city: "Mumbai",
            pincode: "400001",
            latitude: 19.0,
            longitude: 72.0,
            enforce_metsights_pro_gate: false,
            notifications: [],
            slot_detail: null,
          },
        }),
      });
      return;
    }

    if (url.includes("/expert-types") || url.includes("/questionnaire-categories")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: [] }),
      });
      return;
    }

    if (method === "PUT" && url.includes("/engagements/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: { engagement_id: ENGAGEMENT_ID } }),
      });
      return;
    }

    await route.continue();
  });
}

test.describe("Engagement wizard cleanup", () => {
  test("location step hides coordinates; review step exists", async ({ page }) => {
    await mockEditWizard(page, "healthians");
    await page.goto(`/engagements/${ENGAGEMENT_CODE}/edit?step=location`);
    await expect(page.getByLabel("Latitude")).toHaveCount(0);
    await expect(page.getByLabel("Longitude")).toHaveCount(0);

    await page.goto(`/engagements/${ENGAGEMENT_CODE}/edit?step=review`);
    await expect(page.getByTestId("engagement-wizard-review")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  });

  test("offerings hides zone id input and area check for Healthians home collection", async ({ page }) => {
    // Home collection books against each participant's own address, so the venue check is not shown.
    await mockEditWizard(page, "healthians");
    await page.goto(`/engagements/${ENGAGEMENT_CODE}/edit?step=offerings`);
    await expect(page.getByTestId("blood-collection-mode")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel(/Healthians Zone ID/i)).toHaveCount(0);
    await expect(page.getByTestId("healthians-zone-status")).toHaveCount(0);
  });
});