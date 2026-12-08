import { test, expect, type Page } from "@playwright/test";
import { seedAdminSession } from "../fixtures/auth";

const mockService = {
  notification_service_id: 58,
  service_key: "users-onboarded-whatsapp-1",
  display_name: "User onboarded to engagement2",
  channel: "whatsapp",
  is_active: true,
  require_blood_report_url: false,
  require_bio_ai_report_url: false,
  require_participant_detail: false,
  require_otp: false,
  require_session_details: false,
  require_external_link: false,
  template_name: "camp13",
  template_variables: null,
  email_subject: null,
  email_body: null,
  email_html: null,
  created_at: "2026-01-01T00:00:00+00:00",
  can_delete: true,
};

async function mockServiceDetailApis(page: Page, options?: { missingId?: number }) {
  const missingId = options?.missingId;

  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method();

    if (method === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }

    if (url.includes("/employees/auth/me") || url.includes("/employees/auth/refresh-token")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: url.includes("refresh-token")
            ? {
                tokens: {
                  access_token: "e2e-access-token",
                  refresh_token: "e2e-refresh-token",
                },
              }
            : {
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

    if (method === "GET" && request.resourceType() !== "document") {
      const getById = url.match(/\/notifications\/services\/(\d+)(?:\?|$)/);
      if (getById) {
        const id = Number(getById[1]);
        if (missingId != null && id === missingId) {
          await route.fulfill({
            status: 404,
            contentType: "application/json",
            body: JSON.stringify({
              error_code: "NOT_FOUND",
              message: "Service not found",
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ data: { ...mockService, notification_service_id: id }, meta: {} }),
        });
        return;
      }

      if (/\/notifications\/services(?:\?|$)/.test(url)) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            data: [mockService],
            meta: { page: 1, limit: 10, total: 1 },
          }),
        });
        return;
      }
    }

    if (url.includes("/notifications/whatsapp-templates")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { found: false, template_name: mockService.template_name },
          meta: {},
        }),
      });
      return;
    }

    if (url.includes("/api/") || url.includes(":8000/")) {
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

test.describe("Notification service detail (get-by-id API)", () => {
  test.beforeEach(async ({ page }) => {
    await mockServiceDetailApis(page);
    await seedAdminSession(page);
  });

  test("loads detail via GET /notifications/services/:id", async ({ page }) => {
    await page.goto("/notifications/services/58");
    await expect(page).toHaveURL(/\/notifications\/services\/58/);
    await expect(
      page.getByRole("heading", { name: "User onboarded to engagement2" })
    ).toBeVisible();
    await expect(page.getByText("users-onboarded-whatsapp-1").first()).toBeVisible();
    await expect(page.getByText("Display Name", { exact: true })).toBeVisible();
  });

});

test.describe("Notification service detail (missing service)", () => {
  test.beforeEach(async ({ page }) => {
    await mockServiceDetailApis(page, { missingId: 99 });
    await seedAdminSession(page);
  });

  test("shows not found when GET by id returns 404", async ({ page }) => {
    await page.goto("/notifications/services/99");
    await expect(page.getByText(/service not found/i)).toBeVisible();
  });
});