import { test as base, type Page, type Route } from "@playwright/test";
import { seedAdminSession } from "./auth";

const EXPERT_TYPES = [
  { id: 1, type_key: "doctor", type: "Doctor", is_active: true },
  { id: 2, type_key: "nutritionist", type: "Nutritionist", is_active: true },
];

async function fulfillJson(route: Route, data: unknown, meta: Record<string, unknown> = {}) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ data, meta }),
  });
}

export async function mockDiagnosticPackageCreateFormApis(page: Page) {
  let lastCreateBody: Record<string, unknown> | null = null;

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
        employee_id: 9002,
        name: "E2E Admin",
        role: "admin",
        permissions: null,
        pending_task_count: 0,
      });
      return;
    }

    if (url.includes("/expert-types") && method === "GET") {
      await fulfillJson(route, EXPERT_TYPES);
      return;
    }

    if (url.includes("/users") && method === "GET") {
      await fulfillJson(route, [
        {
          user_id: 88001,
          first_name: "Nigel",
          last_name: "Nunes",
          phone: "+919999880001",
          email: "nigel@example.com",
          status: "active",
        },
      ]);
      return;
    }

    if (url.includes("/diagnostic-packages") && method === "POST") {
      lastCreateBody = request.postDataJSON() as Record<string, unknown>;
      await fulfillJson(route, {
        diagnostic_package_id: 55001,
        package_name: lastCreateBody.package_name,
        created_by_user_id: lastCreateBody.custom ? lastCreateBody.owner_user_id : null,
        status: "active",
        package_for: "public",
      });
      return;
    }

    if (/\/diagnostic-packages\/\d+$/.test(url) && method === "GET") {
      await fulfillJson(route, {
        diagnostic_package_id: 55001,
        package_name: "E2E Custom Pkg",
        created_by_user_id: 88001,
        status: "active",
        package_for: "public",
        diagnostic_provider: "healthians",
        same_packages: [],
        no_of_tests: 0,
      });
      return;
    }

    await route.continue();
  });

  return {
    getLastCreateBody: () => lastCreateBody,
  };
}

let _createMocks: Awaited<ReturnType<typeof mockDiagnosticPackageCreateFormApis>> | null = null;

export async function prepareDiagnosticPackageCreateForm(page: Page) {
  await seedAdminSession(page);
  _createMocks = await mockDiagnosticPackageCreateFormApis(page);
}

export function getLastPackageCreateBody() {
  return _createMocks?.getLastCreateBody() ?? null;
}

export const test = base.extend<{ prepared: void }>({
  prepared: [
    async ({ page }, use) => {
      await prepareDiagnosticPackageCreateForm(page);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";