import { test, expect, type Page } from "@playwright/test";
import { seedAdminSession } from "../fixtures/auth";

const ENGAGEMENT_CODE = "B2CCUSTOM";
const ENGAGEMENT_ID = 91001;
const CUSTOM_PKG_ID = 55002;

async function mockEngagementEditApis(page: Page, b2c: boolean) {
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
          data: {
            employee_id: 9001,
            name: "E2E Admin",
            role: "admin",
            permissions: null,
            pending_task_count: 0,
          },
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
            engagement_types: [{ id: 1, code: "bio_ai", name: "Bio AI", is_active: true }],
            organizations: [],
            assessment_packages: [
              { package_id: 1, package_code: "PKG1", display_name: "Pkg 1", status: "active" },
            ],
            diagnostic_packages: [
              {
                diagnostic_package_id: 1,
                package_name: "Public Core",
                diagnostic_provider: "healthians",
                external_package_code: "101",
              },
            ],
            notification_services: [],
            expert_types: [],
          },
        }),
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
              diagnostic_package_id: 1,
              package_group_id: 100,
              package_name: "Public Core",
              diagnostic_provider: "healthians",
              package_group: { healthians: { package_id: 1 } },
              gender_suitability: "both",
            },
          ],
        }),
      });
      return;
    }

    if (b2c && url.includes(`/engagements/${ENGAGEMENT_ID}/custom-package-options`)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            eligible: true,
            groups: [
              {
                diagnostic_package_id: CUSTOM_PKG_ID,
                package_group_id: 200,
                package_name: "Nigel Custom",
                diagnostic_provider: "healthians",
                package_group: { healthians: { package_id: CUSTOM_PKG_ID } },
                gender_suitability: "both",
                created_by_user_id: 88001,
              },
            ],
            diagnostic_packages: [
              {
                diagnostic_package_id: CUSTOM_PKG_ID,
                package_name: "Nigel Custom",
                diagnostic_provider: "healthians",
                external_package_code: "88001",
                created_by_user_id: 88001,
              },
            ],
          },
        }),
      });
      return;
    }

    if (!b2c && url.includes("/custom-package-options")) {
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
            engagement_name: "B2C Custom Test",
            engagement_type: "bio_ai",
            organization_id: b2c ? null : 1,
            assessment_package_id: 1,
            diagnostic_package_id: 1,
            city: "Mumbai",
            slot_duration: 20,
            start_date: "2026-03-01",
            end_date: "2026-03-02",
            status: "running",
          },
        }),
      });
      return;
    }

    await route.continue();
  });
}

test.describe("Engagement edit custom diagnostic package", () => {
  test("B2C engagement shows custom package in offerings dropdown", async ({ page }) => {
    await mockEngagementEditApis(page, true);
    await page.goto(`/engagements/${ENGAGEMENT_CODE}/edit?step=offerings`);
    await expect(page.locator("option", { hasText: "Nigel Custom (Custom)" })).toHaveCount(1);
  });

  test("org engagement does not show custom package label", async ({ page }) => {
    await mockEngagementEditApis(page, false);
    await page.goto(`/engagements/${ENGAGEMENT_CODE}/edit?step=offerings`);
    await expect(page.locator("option", { hasText: "Nigel Custom (Custom)" })).toHaveCount(0);
    await expect(page.locator("option", { hasText: "Public Core" })).toHaveCount(1);
  });
});