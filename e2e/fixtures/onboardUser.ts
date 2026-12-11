import { expect, type Page, type Route } from "@playwright/test";
import { seedAdminSession } from "./auth";
import { ENGAGEMENT_TYPES } from "./onboardingSettings";

export const COMPLEMENTARY_HINT =
  "This package comes with a consultation. Please choose an engagement type that includes consultation";

export const DIAG_PLAIN_ID = 10;
export const DIAG_COMPLEMENTARY_ID = 11;

async function fulfillJson(route: Route, data: unknown, meta: Record<string, unknown> = {}) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ data, meta }),
  });
}

export type OnboardUserMockState = {
  lastOnboardPayload: Record<string, unknown> | null;
};

export async function mockOnboardUserApis(page: Page): Promise<OnboardUserMockState> {
  const state: OnboardUserMockState = { lastOnboardPayload: null };

  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method();

    if (method === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }

    if (url.includes("/employees/auth/me")) {
      await fulfillJson(route, {
        employee_id: 9001,
        name: "E2E Admin",
        role: "admin",
        permissions: null,
        pending_task_count: 0,
      });
      return;
    }

    if (url.includes("/employees/auth/refresh-token")) {
      await fulfillJson(route, {
        employee_id: 9001,
        role: "admin",
        tokens: {
          access_token: "e2e-access-token",
          refresh_token: "e2e-refresh-token",
        },
      });
      return;
    }

    if (url.includes("/engagement-types")) {
      await fulfillJson(route, [...ENGAGEMENT_TYPES]);
      return;
    }

    if (url.includes("/platform-settings/b2c-onboarding")) {
      await fulfillJson(route, {
        default_engagement_type_code: "bio_ai",
        defaults_by_engagement_type: {
          bio_ai: {
            assessment_package_id: 1,
            diagnostic_package_id: DIAG_PLAIN_ID,
            blood_collection_type: "home_collection",
            create_profile_on_metsights: false,
            enroll_for_fitprint_full: false,
          },
          blood_test: {
            assessment_package_id: 1,
            diagnostic_package_id: DIAG_PLAIN_ID,
            blood_collection_type: "home_collection",
            create_profile_on_metsights: false,
            enroll_for_fitprint_full: false,
          },
        },
      });
      return;
    }

    if (url.includes("/diagnostic-packages") && !url.includes("/groups")) {
      await fulfillJson(route, [
        {
          diagnostic_package_id: DIAG_PLAIN_ID,
          package_name: "Plain Panel",
          status: "active",
          complementary_consultation: {},
        },
        {
          diagnostic_package_id: DIAG_COMPLEMENTARY_ID,
          package_name: "Consult Panel",
          status: "active",
          complementary_consultation: { doctor: true, nutritionist: false },
        },
      ]);
      return;
    }

    // Match API users list only — not the SPA route `/users`.
    if (
      method === "GET" &&
      (url.includes("/api/") || url.includes(":8000/")) &&
      /\/users(\?|$)/.test(url) &&
      !url.includes("/public/")
    ) {
      await fulfillJson(route, [], { page: 1, limit: 50, total: 0 });
      return;
    }

    if (method === "POST" && url.includes("/users/public/onboard")) {
      state.lastOnboardPayload = request.postDataJSON() as Record<string, unknown>;
      await fulfillJson(route, {
        user_id: 501,
        created: true,
        is_participant: true,
        engagement_id: 900,
        engagement_code: "ENG-E2E",
        engagement_participant_id: 901,
        assessment_instance_id: 902,
        metsights_record_id: null,
      });
      return;
    }

    if (url.includes("/api/") || url.includes(":8000/")) {
      await fulfillJson(route, {});
      return;
    }

    await route.continue();
  });

  return state;
}

export async function openOnboardUserModal(page: Page) {
  await seedAdminSession(page);
  const state = await mockOnboardUserApis(page);
  await page.goto("/users");
  await page.getByRole("button", { name: "Onboard User" }).click();
  await expectModalOpen(page);
  return state;
}

async function expectModalOpen(page: Page) {
  await page.getByRole("heading", { name: "Onboard User" }).waitFor({ state: "visible" });
}

export async function goToOnboardBookingStep(page: Page) {
  await page.getByRole("button", { name: "Enter a new user" }).click();
  await page.getByPlaceholder("+91 9999999999").fill("9876543210");
  const ageInput = page.locator('input[type="number"]').first();
  await ageInput.fill("30");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByText("Engagement type", { exact: true }).waitFor({ state: "visible" });
}
