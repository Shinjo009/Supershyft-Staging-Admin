import type { Page } from "@playwright/test";
import { CODES, expect, test } from "../fixtures/campJourney";

const ORDER = ["Setup", "Team & Alerts", "Registration", "Pre-camp", "Camp Day", "Reports", "Consultations", "Closure"];

const journey = (page: Page) => page.getByTestId("camp-journey");
const card = (page: Page) => page.getByTestId("camp-journey-step-card");
const stepButtons = (page: Page) => page.locator('[data-testid^="camp-journey-step-"][data-state]');
const step = (page: Page, i: number) => page.getByTestId(`camp-journey-step-${i}`);

async function openCampJourney(page: Page, code: string = CODES.consult) {
  await page.goto(`/engagements/${code}?tab=camp_journey`);
  await expect(journey(page)).toBeVisible();
}

async function stepNames(page: Page): Promise<string[]> {
  return (await stepButtons(page).allTextContents()).map((t) => ORDER.find((n) => t.startsWith(n)) ?? t);
}

/** Clicks every step in turn and returns the text of each card. */
async function everyCardText(page: Page): Promise<string[]> {
  const out: string[] = [];
  const total = await stepButtons(page).count();
  for (let i = 0; i < total; i++) {
    await step(page, i).click();
    await expect(step(page, i)).toHaveAttribute("aria-pressed", "true");
    out.push((await card(page).innerText()) ?? "");
  }
  return out;
}

test.describe("Engagement page: Camp Journey tab", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test("tab is shown only for B2B camp engagements, right after Overview", async ({ page }) => {
    await page.goto(`/engagements/${CODES.consult}`);
    const tabs = page.locator('[data-testid^="engagement-tab-"]');
    await expect(tabs.first()).toHaveText("Overview");
    await expect(tabs.nth(1)).toHaveText("Camp Journey");

    await page.goto(`/engagements/${CODES.home}`);
    await expect(page.getByTestId("engagement-tab-overview")).toBeVisible();
    await expect(page.getByTestId("engagement-tab-camp_journey")).toHaveCount(0);

    await page.goto(`/engagements/${CODES.noOrg}`);
    await expect(page.getByTestId("engagement-tab-overview")).toBeVisible();
    await expect(page.getByTestId("engagement-tab-camp_journey")).toHaveCount(0);
  });

  test("a deep link to the tab on a non camp engagement falls back to Overview", async ({ page, campApi }) => {
    await page.goto(`/engagements/${CODES.home}?tab=camp_journey`);
    await expect(page.getByTestId("engagement-tab-overview")).toHaveAttribute("aria-current", "page");
    await expect(journey(page)).toHaveCount(0);
    expect(campApi.calls).toHaveLength(0);
  });

  test("opening the tab updates the URL, marks the tab current and loads this engagement's journey", async ({
    page,
    campApi,
  }) => {
    await page.goto(`/engagements/${CODES.consult}`);
    await expect(page.getByTestId("engagement-tab-overview")).toHaveAttribute("aria-current", "page");
    expect(campApi.calls).toHaveLength(0); // nothing is fetched until the tab is opened
    await page.getByTestId("engagement-tab-camp_journey").click();
    await expect(page).toHaveURL(/tab=camp_journey/);
    await expect(page.getByTestId("engagement-tab-camp_journey")).toHaveAttribute("aria-current", "page");
    await expect(journey(page)).toBeVisible();
    expect(campApi.calls.length).toBeGreaterThan(0);
    for (const call of campApi.calls) expect(call).toContain("/engagements/9301/camp-journey");
  });

  test("header shows the camp setup chips, participants and journey status", async ({ page }) => {
    await openCampJourney(page);
    await expect(page.getByRole("heading", { name: "Camp Journey" })).toBeVisible();
    await expect(page.getByTestId("camp-journey-chips").getByRole("listitem")).toHaveText([
      "BioAI with Consultation", "Camp collection", "Paid by company", "Offline consultation",
    ]);
    await expect(page.getByTestId("camp-journey-participants")).toHaveText("252 participants");
    await expect(page.getByTestId("camp-journey-status")).toHaveText("In progress");
  });

  test("steps follow the agreed order, with Reports before Consultations", async ({ page }) => {
    await openCampJourney(page);
    const names = await stepNames(page);
    expect(names).toEqual(ORDER);
    expect(names.indexOf("Reports")).toBeLessThan(names.indexOf("Consultations"));
    await expect(step(page, 0)).toHaveAccessibleName("Setup: Completed");
    await expect(step(page, 3)).toHaveAccessibleName("Pre-camp: In progress");
  });

  test("opens the first step that is not completed and switches step on click", async ({ page }) => {
    await openCampJourney(page);
    await expect(step(page, 3)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("camp-journey-step-card-name")).toHaveText("Pre-camp");
    await expect(page.getByTestId("camp-journey-step-card-state")).toHaveText("In progress");
    await expect(page.getByTestId("camp-journey-step-card-tally")).toHaveText("5 of 6 done");

    await step(page, 0).click();
    await expect(step(page, 0)).toHaveAttribute("aria-pressed", "true");
    await expect(step(page, 3)).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("camp-journey-step-card-name")).toHaveText("Setup");
    await expect(page.getByTestId("camp-journey-step-card-state")).toHaveText("Completed");
    await expect(page.getByTestId("camp-journey-step-card-tally")).toHaveText("10 of 10 done");
    await expect(page.getByTestId("camp-journey-line-engagement_created")).toContainText("5 Nov, 14:09");
  });

  test("never shows a percentage or a progress bar on any step", async ({ page }) => {
    await openCampJourney(page);
    for (const text of await everyCardText(page)) expect(text).not.toContain("%");
    await expect(journey(page)).not.toContainText("%");
    await expect(journey(page).getByRole("progressbar")).toHaveCount(0);
    await step(page, 4).click();
    await expect(page.getByTestId("camp-journey-line-right-samples_collected")).toHaveText("229 / 252");
  });

  test("count lines show n / d with done, partial and pending states", async ({ page }) => {
    await openCampJourney(page);
    await step(page, 4).click();
    await expect(page.getByTestId("camp-journey-line-samples_collected")).toHaveAttribute("data-state", "partial");
    await expect(page.getByTestId("camp-journey-line-sub-samples_collected")).toHaveText(
      "19 Nov: 131 of 142 · 20 Nov: 98 of 110"
    );
    await expect(page.getByTestId("camp-journey-line-barcode_recorded")).toHaveAttribute("data-state", "done");
    await expect(page.getByTestId("camp-journey-line-barcode_recorded").getByRole("img", { name: "done" })).toBeVisible();
    await expect(
      page.getByTestId("camp-journey-line-samples_collected").getByRole("img", { name: "in progress" })
    ).toBeVisible();
    await step(page, 3).click();
    await expect(
      page.getByTestId("camp-journey-line-questionnaire_before").getByRole("img", { name: "not yet" })
    ).toBeVisible();
  });

  test("message lines show only the sent count; no line is ever 'failed'", async ({ page }) => {
    await openCampJourney(page);
    await step(page, 3).click();
    await expect(page.getByTestId("camp-journey-line-right-welcome_whatsapp")).toHaveText("252 sent");
    await expect(page.getByTestId("camp-journey-line-right-pretest_whatsapp")).toHaveText("82 sent");
    await expect(page.getByTestId("camp-journey-line-right-pretest_email")).toHaveText("117 sent");
    await expect(page.locator('[data-testid^="camp-journey-line-failed-"]')).toHaveCount(0);
    await expect(card(page)).not.toContainText("failed");

    const total = await stepButtons(page).count();
    for (let i = 0; i < total; i++) {
      await step(page, i).click();
      await expect(card(page).locator('[data-state="failed"]')).toHaveCount(0);
    }
    await expect(stepButtons(page).and(page.locator('[data-state="failed"]'))).toHaveCount(0);
  });

  test("Needs attention appears only on Closure, without the removed items", async ({ page }) => {
    await openCampJourney(page);
    const total = await stepButtons(page).count();
    for (let i = 0; i < total - 1; i++) {
      await step(page, i).click();
      await expect(page.getByTestId("camp-journey-attention")).toHaveCount(0);
    }
    await step(page, total - 1).click();
    const attention = page.getByTestId("camp-journey-attention");
    await expect(attention).toBeVisible();
    await expect(attention.getByRole("heading", { name: "Needs attention" })).toBeVisible();
    await expect(attention.getByRole("listitem")).toHaveCount(4);
    await expect(page.getByTestId("camp-journey-attention-not_collected")).toContainText("23");
    await expect(page.getByTestId("camp-journey-attention-not_collected")).toContainText(
      "Participants without a sample collected"
    );
    await expect(page.getByTestId("camp-journey-attention-consultation_open")).toContainText("95");
    for (const removed of ["Running", "never sent", "Failed messages", "message types"]) {
      await expect(attention).not.toContainText(removed);
    }
    await expect(page.getByTestId("camp-journey-line-end_date_reached")).toContainText("Camp end date reached: 30 Nov 2026");
    await expect(page.getByTestId("camp-journey-line-right-end_date_reached")).toHaveText("Done");
  });

  test("clicking a Needs attention item opens its step and moves focus to it", async ({ page }) => {
    await openCampJourney(page);
    await step(page, 7).click();
    await page.getByRole("button", { name: /95 Opted in but no consultation yet\. Open Consultations/ }).click();
    await expect(page.getByTestId("camp-journey-step-card-name")).toHaveText("Consultations");
    await expect(step(page, 6)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("camp-journey-step-card-name")).toBeFocused();
  });

  test("Consultations step shows only the agreed lines", async ({ page }) => {
    await openCampJourney(page);
    await step(page, 6).click();
    const keys = await card(page).locator('[data-testid^="camp-journey-line-"][data-state]').evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid")?.replace("camp-journey-line-", ""))
    );
    expect(keys).toEqual([
      "opted_in", "consent_taken", "consultation_done", "summary_written", "consultation_guide",
    ]);
    await expect(page.getByTestId("camp-journey-line-consent_taken")).toContainText("Consent taken");
    await expect(page.getByTestId("camp-journey-line-consent_taken")).not.toContainText("OTP");
    await expect(page.getByTestId("camp-journey-line-consultation_done")).not.toContainText("walk in");
    await expect(page.getByTestId("camp-journey-line-opted_in")).toHaveAttribute("data-state", "done");
    await expect(page.getByTestId("camp-journey-line-right-consultation_guide")).toHaveText("13 sent");
    await expect(card(page)).not.toContainText("Consultation reminder");
  });

  test("Team & Alerts has no notification rules; Reports shows the sent lines", async ({ page }) => {
    await openCampJourney(page);
    await step(page, 1).click();
    await expect(card(page)).not.toContainText("Notification rules");
    await step(page, 5).click(); // Reports
    await expect(page.getByTestId("camp-journey-line-blood_report_sent")).toContainText("Blood report sent");
    await expect(page.getByTestId("camp-journey-line-right-blood_report_sent")).toHaveText("229 / 252");
    await expect(page.getByTestId("camp-journey-line-right-bioai_pdf")).toHaveText("146");
    await expect(page.getByTestId("camp-journey-line-bioai_sent")).toContainText("Bio-AI sent");
    await expect(page.getByTestId("camp-journey-line-right-bioai_sent")).toHaveText("155 / 252");
    for (const removed of ["Blood report on WhatsApp", "Blood report email", "JSON generated",
      "Bio-AI report email", "Bio-AI report on WhatsApp"]) {
      await expect(card(page)).not.toContainText(removed);
    }
  });

  test("lines removed from the prototype are not shown anywhere", async ({ page }) => {
    await openCampJourney(page);
    const all = (await everyCardText(page)).join("\n");
    for (const removed of [
      "Client contacts", "Onboarding form", "Ops checklist", "admins", "Employee ID",
      "Assessment record created", "Blood parameters pushed", "Expert recorded", "Ready to book",
      "Camp report", "feedback", "exported",
    ]) {
      expect(all, `"${removed}" should not be shown`).not.toContain(removed);
    }
  });

  test("an engagement type without consultation shows no consultation anywhere", async ({ page }) => {
    await openCampJourney(page, CODES.bioai);
    expect(await stepNames(page)).toEqual(ORDER.filter((n) => n !== "Consultations"));
    await expect(page.getByTestId("camp-journey-chips")).not.toContainText("consultation");
    const all = (await everyCardText(page)).join("\n");
    expect(all).not.toMatch(/consultation|Experts assigned/i);
    await expect(page.getByTestId("camp-journey-attention-consultation_open")).toHaveCount(0);
  });

  test("a blood test camp shows no Bio-AI lines", async ({ page }) => {
    await openCampJourney(page, CODES.blood);
    const all = (await everyCardText(page)).join("\n");
    expect(all).not.toContain("Bio-AI");
    await expect(page.getByTestId("camp-journey-attention-bioai_missing")).toHaveCount(0);
    expect(await stepNames(page)).toContain("Consultations");
  });

  test("keyboard: arrow keys, Home and End move between steps", async ({ page }) => {
    await openCampJourney(page);
    await step(page, 3).focus();
    await page.keyboard.press("ArrowRight");
    await expect(step(page, 4)).toBeFocused();
    await expect(step(page, 4)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("camp-journey-step-card-name")).toHaveText("Camp Day");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("camp-journey-step-card-name")).toHaveText("Pre-camp");
    await page.keyboard.press("End");
    await expect(step(page, 7)).toBeFocused();
    await expect(page.getByTestId("camp-journey-step-card-name")).toHaveText("Closure");
    await page.keyboard.press("Home");
    await expect(step(page, 0)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp-journey-step-card-name")).toHaveText("Setup");
  });

  test("an engagement type that is not set up explains why", async ({ page }) => {
    await page.goto(`/engagements/${CODES.notSetUp}?tab=camp_journey`);
    await expect(page.getByTestId("camp-journey-unavailable")).toHaveText(
      "Camp Journey is not set up for the engagement type 'vifc'."
    );
    await expect(page.getByTestId("camp-journey-tracker")).toHaveCount(0);
  });

  test("shows a loading state while the journey loads", async ({ page, campApi }) => {
    campApi.delayMs(800);
    await page.goto(`/engagements/${CODES.consult}?tab=camp_journey`);
    await expect(page.getByRole("status")).toContainText("Loading camp journey");
    await expect(journey(page)).toBeVisible();
    await expect(page.getByTestId("camp-journey-loading")).toHaveCount(0);
  });

  test("a server error shows a message and Try again recovers", async ({ page, campApi }) => {
    campApi.setFailing(true);
    await page.goto(`/engagements/${CODES.consult}?tab=camp_journey`);
    await expect(page.getByRole("alert")).toContainText("Camp journey could not be loaded");
    await expect(journey(page)).toHaveCount(0);
    campApi.setFailing(false);
    const before = campApi.calls.length;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(journey(page)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(campApi.calls.length).toBe(before + 1);
  });

  test("the header has no Refresh button", async ({ page }) => {
    await openCampJourney(page);
    await expect(page.getByTestId("camp-journey-refresh")).toHaveCount(0);
    await expect(page.getByTestId("camp-journey").getByRole("button", { name: /refresh/i })).toHaveCount(0);
  });

  test("phone width: the journey fits the screen and the tracker scrolls on its own", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCampJourney(page);
    const box = await journey(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(391);

    // The tracker scrolls sideways, and the selected step is brought into view.
    const scroller = page.getByTestId("camp-journey-tracker-scroll");
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await step(page, 3).focus();
    await page.keyboard.press("End");
    await expect(step(page, 7)).toBeInViewport();
    await expect(page.getByTestId("camp-journey-attention")).toBeVisible();
  });
});
