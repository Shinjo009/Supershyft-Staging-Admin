import { test, expect, type Page } from "@playwright/test";
import { seedAdminSession } from "../fixtures/auth";

const mockCatalog = {
  data: [
    {
      code: "system.emergency",
      name: "Emergency alert",
      status: "current",
      variable_groups: ["emergency", "error", "provider", "engagement", "participant"],
      variable_fields: [
        "emergency.title",
        "emergency.severity",
        "error.error_message",
        "provider.name",
        "engagement.engagement_name",
        "participant.name",
      ],
      variable_field_meta: [
        {
          path: "emergency.title",
          label: "Alert title",
          description: "Short headline for the emergency",
        },
        {
          path: "error.error_message",
          label: "Error message",
          description: "Sanitized failure message",
        },
      ],
      default_recipients: ["departments.ops", "departments.tech"],
      trigger_notes: "Internal platform failures",
      legacy_event_code: null,
    },
    {
      code: "users.onboarded",
      name: "User onboarded to engagement",
      status: "current",
      variable_groups: ["user", "participant"],
      variable_fields: ["user.name", "participant.name"],
      variable_field_meta: [],
      default_recipients: ["user", "assistants"],
      trigger_notes: "Enrollment",
      legacy_event_code: "onboarding",
    },
  ],
  meta: {},
};

async function mockWizardApis(page: Page) {
  await seedAdminSession(page);

  await page.route("**/*", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (method === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }

    if (url.includes("/employees/auth/refresh-token") && method === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { tokens: { access_token: "e2e-access-token", refresh_token: "e2e-refresh-token" } },
        }),
      });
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
          meta: {},
        }),
      });
      return;
    }

    if (url.includes("/notifications/catalog/events") && method === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockCatalog),
      });
      return;
    }

    if (url.includes("/notifications/services") && method === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: [], meta: {} }),
      });
      return;
    }

    await route.continue();
  });
}

test.describe("Platform emergency template variables", () => {
  test.beforeEach(async ({ page }) => {
    await mockWizardApis(page);
  });

  test("wizard groups emergency variables and shows meta labels", async ({ page }) => {
    await page.goto("/notifications/notifications/new");
    await page.getByRole("button", { name: /Emergency alert/i }).click();
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Step 3 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Write a new template" }).click();
    await page.getByRole("button", { name: "Email" }).click();

    await expect(page.getByText("Emergency", { exact: true })).toBeVisible();
    await expect(page.getByText("Error", { exact: true })).toBeVisible();
    await expect(page.getByText("Alert title", { exact: true })).toBeVisible();
    await expect(page.getByText("Error message", { exact: true })).toBeVisible();
  });

  test("users.onboarded variables unchanged when emergency mock present", async ({ page }) => {
    await page.goto("/notifications/notifications/new");
    await page.getByRole("button", { name: /User onboarded to engagement/i }).click();
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Step 3 of 3")).toBeVisible();
    await page.getByRole("button", { name: "Write a new template" }).click();
    await page.getByRole("button", { name: "Email" }).click();

    await expect(page.getByRole("listitem", { name: /user\.name/i })).toBeVisible();
    await expect(page.getByRole("listitem", { name: /participant\.name/i })).toBeVisible();
    await expect(page.getByText("Emergency", { exact: true })).not.toBeVisible();
  });
});