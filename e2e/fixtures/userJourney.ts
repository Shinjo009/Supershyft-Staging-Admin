import { test as base, expect, type Page, type Route } from "@playwright/test";
import { seedAdminSession } from "./auth";

export const USER_ID = 14714;
export const EMPTY_USER_ID = 14715;

type NotificationItem = {
  notification_id: number;
  channel: string | null;
  status: string | null;
  service: string | null;
  service_key: string | null;
  completed_at: string | null;
};

type Line = {
  key: string;
  kind: string;
  state: "done" | "pending" | "failed";
  text: string;
  reason?: string | null;
  right: { type: string; value?: string };
  items?: NotificationItem[];
};

/** Notification log, newest completed first, not completed rows last (backend order). */
export const NOTIFICATION_LOG: NotificationItem[] = [
  { notification_id: 903, channel: "whatsapp", status: "sent", service: "Pre-Test Guidlines", service_key: "pretest-whatsapp", completed_at: "2026-09-23T12:30:00+00:00" },
  { notification_id: 902, channel: "email", status: "sent", service: "Welcome to Supershyft", service_key: "welcome-email", completed_at: "2026-09-22T04:40:00+00:00" },
  { notification_id: 901, channel: "whatsapp", status: "failed", service: "BioAI Report", service_key: "send-bioai-whatsapp", completed_at: null },
];

const time = (value: string) => ({ type: "time", value });
const done = (key: string, text: string, right: Line["right"] = { type: "none" }): Line => ({
  key, kind: "timestamp", state: "done", text, reason: null, right,
});
const pending = (key: string, text: string): Line => ({
  key, kind: "timestamp", state: "pending", text, reason: null, right: { type: "none" },
});

function step(name: string, lines: Line[], state: string) {
  return { name, state, done: lines.filter((l) => l.state === "done").length, total: lines.length, lines };
}

/** In progress, with a failed payment: needs attention. Opens by default (newest not completed). */
export const IN_PROGRESS = {
  engagement_id: 2002,
  engagement_name: "Acme camp",
  engagement_code: "ENG-2026-09447",
  engagement_type: "bio_ai_with_consultation",
  engagement_type_name: "BioAI with Consultation",
  engagement_status: "running",
  combination: { engagement_type: "bio_ai_with_consultation", blood_collection_type: "home_collection", payment_type: "paid_by_patient", consultation_mode: "online" },
  summary: { booked_at: "2026-09-22T04:30:00+00:00", collection_date: "2026-09-24", consultation_date: "2026-10-02", consultation_slot: "4:30 PM" },
  unsupported_reason: null,
  journey: {
    name: "BioAIWithConsultation_HomeCollection_PaidByPatient_Online",
    key: "bio_ai_with_consultation|home_collection|paid_by_patient|online",
    status: "needs_attention",
    steps: [
      step("Account", [done("account_created", "Account created", time("2026-09-20T03:10:00+00:00"))], "completed"),
      step("Booking", [
        done("bioai_booking_created", "Bio-AI service booking created", time("2026-09-22T04:30:00+00:00")),
        done("slot_home", "Home collection slot: 24 Sep 2026 8:30 AM, lab Healthians"),
        { key: "payment_completed", kind: "timestamp", state: "failed", text: "Payment failed: Rs 1,999 via upi", reason: "Card declined by bank", right: time("2026-09-22T04:35:00+00:00") },
      ], "failed"),
      step("Setup", [
        done("engagement_created", "Engagement created: Acme camp (ENG-2026-09447)", time("2026-09-18T06:00:00+00:00")),
        done("engagement_dates", "Engagement dates: 22 Sep 2026 to 2 Oct 2026"),
      ], "completed"),
      step("Assessment", [
        { key: "user_onboarded", kind: "no_timestamp", state: "done", text: "User onboarded", reason: null, right: { type: "done" } },
        done("primary_assessment_created", "Primary assessment created", time("2026-09-22T05:00:00+00:00")),
        pending("questionnaire_completed", "Health assessment questionnaire: 2 of 5 SuperShyft categories completed"),
      ], "in_progress"),
      step("Data Sync", [pending("metsights_profile", "MetSights profile created"), pending("assessment_synced", "Primary assessment synced to MetSights")], "pending"),
      step("Notifications", [{
        key: "notifications", kind: "count", state: "done", text: "Notifications sent: 3 (WhatsApp 2, Email 1), failed 1", reason: null, right: { type: "none" },
        items: NOTIFICATION_LOG,
      }], "completed"),
      step("Collection", [pending("sample_home", "Sample collected at home")], "pending"),
      step("Reports", [pending("blood_report_loaded", "Blood report loaded"), pending("blood_params_pushed", "Blood parameters pushed to MetSights"), pending("bioai_json", "Bio-AI report JSON generated"), pending("bioai_pdf", "Bio-AI report PDF generated")], "pending"),
      step("Consultation", [pending("consult_booked", "Consultation slot booked"), pending("consult_online", "Online consultation"), pending("consult_done", "Consultation completed")], "pending"),
      step("Completion", [pending("engagement_completed", "Engagement transitioned Running -> Completed")], "pending"),
    ],
  },
};

/** Fully completed journey: collapsed, no card open when expanded. */
export const COMPLETED = {
  engagement_id: 2003,
  engagement_name: "Blood drive",
  engagement_code: "ENG-BT-1",
  engagement_type: "blood_test",
  engagement_type_name: "Blood Test",
  engagement_status: "completed",
  combination: { engagement_type: "blood_test", blood_collection_type: "camp_collection", payment_type: "paid_by_group", consultation_mode: null },
  summary: { booked_at: "2026-08-02T05:00:00+00:00", collection_date: "2026-08-04", consultation_date: null, consultation_slot: null },
  unsupported_reason: null,
  journey: {
    name: "BloodTest_CampCollection_PaidByGroup",
    key: "blood_test|camp_collection|paid_by_group|-",
    status: "completed",
    steps: ["Account", "Booking", "Setup", "Assessment", "Data Sync", "Notifications", "Collection", "Reports", "Completion"].map((name) =>
      step(name, [done(`${name}_line`.toLowerCase().replace(" ", "_"), `${name} done`, name === "Completion" ? { type: "date", value: "2026-08-10" } : { type: "none" })], "completed")
    ),
  },
};

/** Legacy engagement without a type: explained, no tracker. */
export const UNSUPPORTED = {
  engagement_id: 2001,
  engagement_name: "Legacy",
  engagement_code: "LEG-1",
  engagement_type: null,
  engagement_type_name: "Engagement",
  engagement_status: "draft",
  combination: { engagement_type: null, blood_collection_type: null, payment_type: null, consultation_mode: null },
  summary: { booked_at: null, collection_date: null, consultation_date: null, consultation_slot: null },
  unsupported_reason: "This engagement has no engagement type set, so its journey can't be shown.",
  journey: null,
};

async function fulfillJson(route: Route, data: unknown) {
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data, meta: {} }) });
}

export async function mockUserJourneyApis(page: Page) {
  const calls: string[] = [];
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (method === "OPTIONS") return route.fulfill({ status: 204 });
    if (url.includes("/employees/auth/me")) {
      return fulfillJson(route, { employee_id: 9001, name: "E2E Admin", role: "admin", permissions: null, pending_task_count: 0 });
    }
    const m = url.match(/\/users\/(\d+)\/participant-journey\/engagements/);
    if (m) {
      calls.push(url);
      const id = Number(m[1]);
      return fulfillJson(route, {
        user_id: id,
        user: { user_id: id, first_name: "Journey", last_name: "TestUser", phone: "******6151" },
        engagements: id === EMPTY_USER_ID ? [] : [IN_PROGRESS, COMPLETED, UNSUPPORTED],
      });
    }
    if (url.includes("/api/") || url.includes(":8000/")) return fulfillJson(route, {});
    return route.continue();
  });
  return { calls };
}

export const test = base.extend<{ journeyApi: { calls: string[] } }>({
  journeyApi: [
    async ({ page }, use) => {
      await seedAdminSession(page);
      await use(await mockUserJourneyApis(page));
    },
    { auto: true },
  ],
});

export { expect };
