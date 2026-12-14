import { test as base, expect, type Page, type Route } from "@playwright/test";
import { seedAdminSession } from "./auth";

/** Engagement codes the mocked /engagements/by-code endpoint knows. */
export const CODES = {
  consult: "CJ-CONSULT",
  bioai: "CJ-BIOAI",
  blood: "CJ-BLOOD",
  home: "CJ-HOME",
  noOrg: "CJ-NOORG",
  notSetUp: "CJ-NOTSETUP",
  broken: "CJ-BROKEN",
} as const;

const IDS: Record<string, number> = {
  [CODES.consult]: 9301,
  [CODES.bioai]: 9302,
  [CODES.blood]: 9303,
  [CODES.home]: 9304,
  [CODES.noOrg]: 9305,
  [CODES.notSetUp]: 9306,
  [CODES.broken]: 9307,
};

type Line = {
  key: string;
  kind: "fact" | "count" | "message" | "date";
  state: "done" | "partial" | "pending";
  text: string;
  sub: string | null;
  right: Record<string, unknown>;
};

const fact = (key: string, text: string, sub: string | null = null, right: Record<string, unknown> = { type: "done" }): Line =>
  ({ key, kind: "fact", state: "done", text, sub, right });
const count = (key: string, text: string, n: number, d: number, sub: string | null = null, anyDone = false): Line => ({
  key, kind: "count", text, sub, right: { type: "count", n, d },
  state: anyDone ? (n > 0 ? "done" : "pending") : d > 0 && n >= d ? "done" : n > 0 ? "partial" : "pending",
});
/** A count line shown without its total (config show_total: false); state still uses d. */
const number = (key: string, text: string, n: number, d: number): Line => ({
  key, kind: "count", text, sub: null, right: { type: "number", n },
  state: d > 0 && n >= d ? "done" : n > 0 ? "partial" : "pending",
});
/** Message lines carry only the number of people the message was sent to (no failed count). */
const msg = (key: string, text: string, sent: number): Line =>
  ({ key, kind: "message", state: sent > 0 ? "done" : "pending", text, sub: null, right: { type: "messages", sent } });

function step(key: string, name: string, subtitle: string | null, lines: Line[], attention?: unknown[]) {
  const done = lines.filter((l) => l.state === "done").length;
  const state = done === lines.length ? "completed" : lines.some((l) => l.state !== "pending") ? "in_progress" : "pending";
  return { key, name, subtitle, state, done, total: lines.length, lines, ...(attention ? { attention } : {}) };
}

/** A realistic BioAI with Consultation camp (numbers from a real two day camp). */
export function consultJourney(options: { consultation?: boolean; bioAi?: boolean } = {}) {
  const consultation = options.consultation ?? true;
  const bioAi = options.bioAi ?? true;
  const setup = [
    fact("organization", "Organization linked: Acme Corp", "Industry: BFSI"),
    fact("engagement_created", "Engagement created: CJ-CONSULT, camp no 6141026", null,
      { type: "time", value: "2026-11-05T08:39:31+00:00" }),
    fact("venue", "Venue: Mumbai", "Aarey Milk Colony, Goregaon East"),
    fact("camp_dates", "Camp dates: 14 Oct 2026 to 30 Nov 2026"),
    fact("engagement_type", consultation ? "BioAI with Consultation, paid by company" : "BioAI, paid by company"),
    ...(consultation ? [fact("consultation_mode", "Consultation: Offline (Doctor)")] : []),
    fact("assessment_package", "Assessment: MetSights Essentials",
      "FitPrint Full on · MetSights profiles on · Copy previous answers on"),
    fact("diagnostic_package", "Diagnostic package: Acme 2026"),
    fact("collection_slots", "Collection slots: 19 and 20 Nov", "Room 1 · 07:30 to 10:30"),
    ...(consultation ? [fact("consultation_slots", "Consultation slots: 21 and 22 Nov", "Room 1 · 07:00 to 12:00")] : []),
  ];
  const team = [
    fact("ops_staff", "Ops staff assigned: 6"),
    fact("phlebos", "Phlebos assigned: 14"),
    ...(consultation ? [fact("experts", "Experts assigned: 7")] : []),
  ];
  const registration = [
    fact("enrolled", "Participants enrolled: 252", "First 18 Nov, 12:40 · last 23 Nov, 10:57", { type: "none" }),
    count("metsights_profile", "MetSights profile created", 252, 252),
    count("primary_assessment", "Primary assessment assigned (MetSights Essentials)", 252, 252),
    count("fitprint_assessment", "FitPrint Full assessment assigned", 252, 252),
    count("collection_slot_booked", "Collection slot booked", 252, 252, "19 Nov: 142 · 20 Nov: 110"),
  ];
  const precamp = [
    msg("welcome_whatsapp", "Welcome on WhatsApp", 252),
    msg("welcome_email", "Welcome email", 250),
    msg("pretest_whatsapp", "Pre-test guidelines on WhatsApp", 82),
    msg("pretest_email", "Pre-test guidelines email", 117),
    msg("questionnaire_before", "Questionnaire reminder, day before", 0),
    msg("booking_guide", "Booking guide to phlebos and staff", 19),
  ];
  const campDay = [
    count("samples_collected", "Samples collected", 229, 252, "19 Nov: 131 of 142 · 20 Nov: 98 of 110"),
    count("barcode_recorded", "Barcode recorded", 229, 229),
    count("questionnaire_complete", "Questionnaire complete", 170, 252, "81 partly done · 1 not started"),
    msg("questionnaire_after", "Questionnaire reminder, day after", 35),
  ];
  const reports = [
    count("blood_report_received", "Blood report received from lab", 229, 229),
    count("blood_report_sent", "Blood report sent", 229, 252),
    ...(bioAi
      ? [
          number("bioai_pdf", "Bio-AI report PDF generated", 146, 229),
          count("bioai_sent", "Bio-AI sent", 155, 252),
        ]
      : []),
  ];
  const consultations = [
    count("opted_in", "Opted in for consultation", 226, 252, "Doctor", true),
    count("consent_taken", "Consent taken", 41, 226),
    count("consultation_done", "Consultation done", 131, 226),
    count("summary_written", "Consultation summary written", 2, 131),
    msg("consultation_guide", "Consultation guide to experts", 13),
  ];
  const attention = [
    { key: "not_collected", n: 23, text: "Participants without a sample collected", goto: "camp_day" },
    { key: "questionnaire_open", n: 82, text: "Questionnaires not complete", goto: "camp_day" },
    ...(bioAi ? [{ key: "bioai_missing", n: 67, text: "Collected but no Bio-AI report yet", goto: "reports" }] : []),
    ...(consultation
      ? [{ key: "consultation_open", n: 95, text: "Opted in but no consultation yet", goto: "consultations" }]
      : []),
  ];
  const steps = [
    step("setup", "Setup", "Created 5 Nov", setup),
    step("team", "Team & Alerts", "27 assigned", team),
    step("registration", "Registration", "18 to 23 Nov", registration),
    step("precamp", "Pre-camp", "Messages", precamp),
    step("camp_day", "Camp Day", "19 and 20 Nov", campDay),
    step("reports", "Reports", "20 to 21 Nov", reports),
    ...(consultation ? [step("consultations", "Consultations", "21 and 22 Nov", consultations)] : []),
    step("closure", "Closure", "Ends 30 Nov", [
      { key: "end_date_reached", kind: "date", state: "done", text: "Camp end date reached: 30 Nov 2026", sub: null,
        right: { type: "done" } },
    ], attention),
  ];
  return { status: "in_progress", steps };
}

function header(code: string, typeCode: string, typeName: string, consultation: boolean, bioAi: boolean) {
  return {
    engagement_id: IDS[code], name: "Acme camp", code, status: "running", organization: "Acme Corp", city: "Mumbai",
    start_date: "2026-10-14", end_date: "2026-11-30", camp_no: 6141026, engagement_type: typeCode,
    engagement_type_name: typeName, payment_type: "paid_by_group", consultation_mode: consultation ? "offline" : null,
    participants: 252, offers_consultation: consultation, offers_bio_ai: bioAi,
  };
}

function campJourneyResponse(code: string) {
  const id = IDS[code];
  if (code === CODES.bioai) {
    return { engagement_id: id, applies: true, reason: null,
      header: header(code, "bio_ai", "BioAI", false, true), journey: consultJourney({ consultation: false }) };
  }
  if (code === CODES.blood) {
    return { engagement_id: id, applies: true, reason: null,
      header: header(code, "blood_test_with_consultation", "Blood Test with Consultation", true, false),
      journey: consultJourney({ bioAi: false }) };
  }
  if (code === CODES.notSetUp) {
    return { engagement_id: id, applies: false, reason: "Camp Journey is not set up for the engagement type 'vifc'.",
      header: header(code, "vifc", "Aurae - Face Scan", false, false), journey: null };
  }
  return { engagement_id: id, applies: true, reason: null,
    header: header(code, "bio_ai_with_consultation", "BioAI with Consultation", true, true), journey: consultJourney() };
}

function engagementFor(code: string) {
  return {
    engagement_id: IDS[code] ?? 9301,
    engagement_name: "Acme camp",
    engagement_code: code,
    city: "Mumbai",
    status: "running",
    start_date: "2026-10-14",
    end_date: "2026-11-30",
    participant_count: 252,
    assessment_package_id: 1,
    diagnostic_package_id: 1,
    slot_duration: 20,
    engagement_type: 5,
    consultation_mode: "offline",
    organization_id: code === CODES.noOrg ? null : 42,
    camp_no: 6141026,
    blood_collection_type: code === CODES.home ? "home_collection" : "camp_collection",
    slot_detail: null,
  };
}

async function fulfillJson(route: Route, data: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(status === 200 ? { data, meta: {} } : data) });
}

/**
 * calls: every camp journey request (React StrictMode in dev runs the first load twice, so
 * tests compare counts before and after an action instead of asserting absolute numbers).
 * setFailing(true): every camp journey request fails until setFailing(false).
 */
export type CampJourneyApi = { calls: string[]; setFailing: (on: boolean) => void; delayMs: (ms: number) => void };

export async function mockCampJourneyApis(page: Page): Promise<CampJourneyApi> {
  const calls: string[] = [];
  let failing = false;
  let delay = 0;
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204 });
    if (url.includes("/employees/auth/me")) {
      return fulfillJson(route, { employee_id: 9001, name: "E2E Admin", role: "admin", permissions: null, pending_task_count: 0 });
    }
    if (url.includes("/engagements/by-code/")) {
      const code = decodeURIComponent(url.split("/engagements/by-code/")[1]?.split("?")[0] ?? "");
      return fulfillJson(route, engagementFor(code));
    }
    const journey = url.match(/\/engagements\/(\d+)\/camp-journey/);
    if (journey) {
      calls.push(url);
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const id = Number(journey[1]);
      const code = Object.keys(IDS).find((c) => IDS[c] === id) ?? CODES.consult;
      if (code === CODES.broken || failing) {
        return fulfillJson(route, { error_code: "SERVER_ERROR", message: "Camp journey could not be loaded" }, 500);
      }
      return fulfillJson(route, campJourneyResponse(code));
    }
    if (url.includes("/engagements/form-bootstrap")) {
      return fulfillJson(route, {
        engagement_types: [{ id: 5, code: "bio_ai_with_consultation", display_name: "BioAI with Consultation", is_active: true }],
        organizations: [{ organization_id: 42, name: "Acme Corp" }],
        assessment_packages: [], diagnostic_packages: [], notification_services: [], expert_types: [],
      });
    }
    if (url.includes("/engagement-types")) {
      return fulfillJson(route, [{ id: 5, code: "bio_ai_with_consultation", display_name: "BioAI with Consultation", is_active: true }]);
    }
    if (/\/engagements\/\d+\/checklists/.test(url)) return fulfillJson(route, []);
    // Overview tab data, so the default tab renders when a test lands on it.
    if (/\/engagements\/\d+\/data-completeness/.test(url)) {
      return fulfillJson(route, {
        summary: {
          total_participants: 252, with_booking_id: 229, blood_report: 229, blood_values: 229, bio_ai_report: 146,
          bio_ai_json: 162, fitprint_report: 0, fitprint_values: 0, questionnaire_filled: 170,
        },
        participants: [],
      });
    }
    if (/\/engagements\/\d+\/progress-report/.test(url)) {
      return fulfillJson(route, {
        total_registered: 252, blood_collected: 229, questionnaire_filled: 170, blood_report_sent: 229,
        bio_ai_report_sent: 146, consultation_done: 131,
      });
    }
    if (/\/engagements\/\d+\/day-wise-summary/.test(url)) {
      return fulfillJson(route, { blood_collection_dates: [], consultation_dates: [], blood_collection: {}, consultation: {} });
    }
    if (/\/engagements\/\d+\/booking-summary/.test(url)) {
      return fulfillJson(route, {
        today_expected_booking_count: 0, today_pending_booking_count: 0, today_booking_count: 0, total_booking_count: 0,
        completed_booking_count: 0, pending_booking_count: 0, cancelled_booking_count: 0, as_of_date: "2026-11-19",
      });
    }
    if (url.includes("/api/") || url.includes(":8000/")) return fulfillJson(route, {});
    return route.continue();
  });
  return {
    calls,
    setFailing: (on) => {
      failing = on;
    },
    delayMs: (ms) => {
      delay = ms;
    },
  };
}

export const test = base.extend<{ campApi: CampJourneyApi }>({
  campApi: [
    async ({ page }, use) => {
      await seedAdminSession(page);
      await use(await mockCampJourneyApis(page));
    },
    { auto: true },
  ],
});

export { expect };
