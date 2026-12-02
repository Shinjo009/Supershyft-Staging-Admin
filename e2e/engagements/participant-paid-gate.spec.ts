import { test, expect, type Page } from "@playwright/test";
import { seedAdminSession } from "../fixtures/auth";

const ENGAGEMENT_ID = 9101;
const ENGAGEMENT_CODE = "E2E-PAID-GATE";
const ENGAGEMENT_NAME = "E2E Paid Gate";

const PAID_PARTICIPANT = {
  engagement_participant_id: 1,
  user_id: 1001,
  engagement_id: ENGAGEMENT_ID,
  first_name: "Paid",
  last_name: "User",
  paid: true,
  booking_id: null,
  engagement_date: "2026-06-15",
  slot_start_time: "09:00",
  phone: "9000000001",
  email: "paid@example.com",
};

const UNPAID_PARTICIPANT = {
  engagement_participant_id: 2,
  user_id: 1002,
  engagement_id: ENGAGEMENT_ID,
  first_name: "Unpaid",
  last_name: "User",
  paid: false,
  booking_id: null,
  engagement_date: null,
  slot_start_time: null,
  phone: "9000000002",
  email: "unpaid@example.com",
};

const MOCK_ENGAGEMENT = {
  engagement_id: ENGAGEMENT_ID,
  engagement_code: ENGAGEMENT_CODE,
  engagement_name: ENGAGEMENT_NAME,
  status: "running",
  payment_type: "paid_by_patient",
  blood_collection_type: "home_collection",
  booking_readiness: { ready: true },
  diagnostic_provider: "orange_health",
  start_date: "2026-01-01",
  end_date: "2026-12-31",
};

async function mockConsolePaidGate(page: Page) {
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
          meta: {},
        }),
      });
      return;
    }

    if (url.includes("/engagements/console/engagements")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [
            {
              ...MOCK_ENGAGEMENT,
              participant_count: 2,
            },
          ],
          meta: {},
        }),
      });
      return;
    }

    if (new RegExp(`/engagements/${ENGAGEMENT_ID}/console/bootstrap`).test(url)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            engagement: MOCK_ENGAGEMENT,
            participants: [PAID_PARTICIPANT, UNPAID_PARTICIPANT],
            filter_facets: {},
          },
          meta: { page: 1, limit: 10, total: 2 },
        }),
      });
      return;
    }

    if (url.includes("/participants") && method === "POST" && url.includes("load-blood")) {
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Payment required",
          error_code: "PAYMENT_REQUIRED",
        }),
      });
      return;
    }

    await route.continue();
  });
}

test.describe("Unpaid participant gating", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test("console shows unpaid badge and disabled book action with tooltip", async ({ page }) => {
    await mockConsolePaidGate(page);
    await page.goto(`/engagements/${ENGAGEMENT_ID}/console`);

    const unpaidRow = page.getByRole("row", { name: /Unpaid User/ });
    await expect(unpaidRow.locator("span.rounded-full", { hasText: "Unpaid" })).toBeVisible();
    await expect(
      page.getByRole("row", { name: /Paid User/ }).getByRole("cell", { name: "Paid", exact: true })
    ).toBeVisible();

    await unpaidRow.getByRole("button", { name: "Actions" }).click();
    const bookButton = page.getByRole("button", { name: "Book", exact: true });
    await expect(bookButton).toBeVisible();
    await expect(bookButton).toBeDisabled();
    await expect(bookButton).toHaveAttribute(
      "title",
      "Payment pending. Mark as paid to enable this."
    );
  });
});