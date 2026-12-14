import {
  test,
  expect,
  USER_ID,
  EMPTY_USER_ID,
  IN_PROGRESS,
  COMPLETED,
  UNSUPPORTED,
  NOTIFICATION_LOG,
  BIOAI_ASSESSMENT,
  BLOOD_ASSESSMENT,
} from "../fixtures/userJourney";

const row = (page: import("@playwright/test").Page, id: number) => page.getByTestId(`journey-engagement-${id}`);

test.describe("User Journey page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/users/${USER_ID}/journey`);
    await expect(page.getByRole("heading", { name: "User Journey" })).toBeVisible();
  });

  test("header shows back link, title and the user line", async ({ page, journeyApi }) => {
    await expect(page.getByTestId("journey-back")).toHaveText(/User details/);
    await expect(page.getByTestId("journey-user-line")).toHaveText(`Journey TestUser  ·  ******6151  ·  ${USER_ID}`);
    expect(journeyApi.calls.some((u) => u.includes(`/users/${USER_ID}/participant-journey/engagements`))).toBe(true);
    expect(journeyApi.calls.some((u) => u.includes(`/users/${USER_ID}/participant-journey/page-bootstrap`))).toBe(true);
    await expect(page.getByText("Metsights profile ID")).toBeVisible();
  });

  test("assessment detail shows under BioAI with consultation steps", async ({ page }) => {
    const r = row(page, IN_PROGRESS.engagement_id);
    const assessment = r.getByTestId(`assessment-detail-${IN_PROGRESS.engagement_id}`);
    await expect(assessment).toBeVisible();
    await expect(assessment.getByRole("heading", { name: "Assessment detail" })).toBeVisible();
    await expect(assessment).toContainText(BIOAI_ASSESSMENT.package_display_name);
    await expect(assessment).toContainText(`#${BIOAI_ASSESSMENT.assessment_instance_id}`);
    await expect(assessment).not.toContainText(BLOOD_ASSESSMENT.package_display_name);

    await assessment.getByRole("button", { name: "View" }).click();
    const modal = page.getByRole("dialog");
    await expect(modal.getByText("Assessment detail")).toBeVisible();
    await expect(modal).toContainText(BIOAI_ASSESSMENT.package_display_name);
    await expect(modal).toContainText("Height (cm)");
    await expect(modal).toContainText("172");
  });

  test("one row per engagement with type, status tag, subtitle and journey status", async ({ page }) => {
    const r = row(page, IN_PROGRESS.engagement_id);
    await expect(r.getByRole("heading", { name: "BioAI with Consultation" })).toBeVisible();
    await expect(r.getByTestId("journey-engagement-status")).toHaveText("running");
    await expect(r.getByTestId("journey-engagement-status")).toHaveCSS("text-transform", "uppercase");
    await expect(r.getByTestId("journey-engagement-subtitle")).toHaveText(
      "ENG-2026-09447  ·  Booked 22 Sep 2026  ·  Collection: 24 Sep 2026  ·  Consultation: 2 Oct 2026, 4:30 PM"
    );
    await expect(r.getByTestId("journey-status")).toHaveText("Needs attention");
    await expect(row(page, COMPLETED.engagement_id).getByTestId("journey-status")).toHaveText("Completed");
    // A part with no data is left out: no consultation for Blood Test.
    await expect(row(page, COMPLETED.engagement_id).getByTestId("journey-engagement-subtitle")).not.toContainText(
      "Consultation"
    );
  });

  test("first engagement that is not completed opens; others start collapsed", async ({ page }) => {
    await expect(row(page, IN_PROGRESS.engagement_id).getByTestId("journey-toggle")).toHaveText(/Hide journey/);
    await expect(row(page, COMPLETED.engagement_id).getByTestId("journey-toggle")).toHaveText(/View journey/);
    await expect(row(page, UNSUPPORTED.engagement_id).getByTestId("journey-toggle")).toHaveText(/View journey/);
    await expect(row(page, COMPLETED.engagement_id).getByTestId("journey-tracker")).toHaveCount(0);
  });

  test("tracker shows only this combination's steps with their states", async ({ page }) => {
    const r = row(page, IN_PROGRESS.engagement_id);
    for (const [i, s] of IN_PROGRESS.journey.steps.entries()) {
      const circle = r.getByTestId(`journey-step-${i}`);
      await expect(circle).toHaveAttribute("data-state", s.state);
      await expect(circle).toContainText(s.name);
    }
    await expect(r.getByTestId(`journey-step-${IN_PROGRESS.journey.steps.length}`)).toHaveCount(0);
  });

  test("detail card opens on the first step that is not completed and lists its lines", async ({ page }) => {
    const r = row(page, IN_PROGRESS.engagement_id);
    const card = r.getByTestId("journey-step-card");
    await expect(card.getByTestId("journey-step-card-name")).toHaveText("Booking");
    await expect(card.getByTestId("journey-step-card-state")).toHaveText("Failed");
    await expect(card.getByTestId("journey-step-card-tally")).toHaveText("2 of 3 steps");

    await expect(card.getByTestId("journey-line-bioai_booking_created")).toHaveAttribute("data-state", "done");
    await expect(card.getByTestId("journey-line-right-bioai_booking_created")).toHaveText("22 Sep, 10:00"); // IST
    await expect(card.getByTestId("journey-line-right-slot_home")).toHaveText("--");

    const pay = card.getByTestId("journey-line-payment_completed");
    await expect(pay).toHaveAttribute("data-state", "failed");
    await expect(pay).toContainText("Payment failed: Rs 1,999 via upi");
    await expect(pay).toContainText("Card declined by bank");
    await expect(pay.getByLabel("failed")).toBeVisible();
  });

  test("clicking a circle switches the card; clicking it again closes it", async ({ page }) => {
    const r = row(page, IN_PROGRESS.engagement_id);
    await r.getByTestId("journey-step-3").click();
    const card = r.getByTestId("journey-step-card");
    await expect(card.getByTestId("journey-step-card-name")).toHaveText("Assessment");
    await expect(card.getByTestId("journey-step-card-state")).toHaveText("In progress");
    await expect(card.getByTestId("journey-step-card-tally")).toHaveText("2 of 3 steps");
    await expect(card.getByTestId("journey-line-right-user_onboarded")).toHaveText("Done");
    const q = card.getByTestId("journey-line-questionnaire_completed");
    await expect(q).toHaveAttribute("data-state", "pending");
    await expect(q).toContainText("2 of 5 SuperShyft categories");
    await expect(q.getByLabel("not yet")).toBeVisible();
    await expect(r.getByTestId("journey-step-3")).toHaveAttribute("aria-pressed", "true");

    await r.getByTestId("journey-step-3").click();
    await expect(r.getByTestId("journey-step-card")).toHaveCount(0);
  });

  test("notifications step shows the log with service, channel and completed at", async ({ page }) => {
    const r = row(page, IN_PROGRESS.engagement_id);
    // The default card (Booking) has no log.
    await expect(r.getByTestId("journey-notification-log")).toHaveCount(0);

    await r.getByTestId("journey-step-5").click();
    const card = r.getByTestId("journey-step-card");
    await expect(card.getByTestId("journey-step-card-name")).toHaveText("Notifications");
    await expect(card.getByTestId("journey-line-notifications")).toContainText("Notifications sent: 3");

    const log = card.getByTestId("journey-notification-log");
    await expect(log.getByRole("columnheader")).toHaveText(["Service", "Channel", "Completed at"]);
    const rows = log.locator("tbody tr");
    await expect(rows).toHaveCount(NOTIFICATION_LOG.length);

    // Backend order is kept: newest completed first, not completed last.
    const expected = [
      ["Pre-Test Guidlines", "WhatsApp", "23 Sep, 18:00"], // IST
      ["Welcome to Supershyft", "Email", "22 Sep, 10:10"],
      ["BioAI Report", "WhatsAppFailed", "--"],
    ];
    for (const [i, [service, channel, completedAt]] of expected.entries()) {
      const tr = rows.nth(i);
      await expect(tr).toHaveAttribute("data-testid", `journey-notification-${NOTIFICATION_LOG[i].notification_id}`);
      const svc = tr.getByTestId("journey-notification-service");
      await expect(svc).toHaveText(service);
      await expect(svc).toHaveAttribute("title", NOTIFICATION_LOG[i].service_key ?? "");
      await expect(tr.getByTestId("journey-notification-channel")).toHaveText(channel);
      await expect(tr.getByTestId("journey-notification-completed-at")).toHaveText(completedAt);
    }
    await expect(rows.nth(0).getByTestId("journey-notification-status")).toHaveCount(0);
    await expect(rows.nth(2).getByTestId("journey-notification-status")).toHaveText("Failed");
  });

  test("completed journey expands with all steps ticked and no card open", async ({ page }) => {
    const r = row(page, COMPLETED.engagement_id);
    await r.getByTestId("journey-toggle").click();
    await expect(r.getByTestId("journey-toggle")).toHaveText(/Hide journey/);
    await expect(r.locator('[data-testid^="journey-step-"][data-state="completed"]')).toHaveCount(9);
    await expect(r.getByTestId("journey-step-card")).toHaveCount(0);
    await r.getByTestId("journey-step-8").click();
    await expect(r.getByTestId("journey-line-right-completion_line")).toHaveText("10 Aug 2026");
    await r.getByTestId("journey-toggle").click();
    await expect(r.getByTestId("journey-tracker")).toHaveCount(0);
  });

  test("engagement without a configured journey explains why", async ({ page }) => {
    const r = row(page, UNSUPPORTED.engagement_id);
    await r.getByTestId("journey-toggle").click();
    await expect(r.getByTestId("journey-unsupported")).toHaveText(UNSUPPORTED.unsupported_reason);
    await expect(r.getByTestId("journey-status")).toHaveCount(0);
  });

  test("a row the admin opened stays open (no reset by a late response)", async ({ page }) => {
    const r = row(page, COMPLETED.engagement_id);
    await r.getByTestId("journey-toggle").click();
    await page.waitForTimeout(500);
    await expect(r.getByTestId("journey-toggle")).toHaveText(/Hide journey/);
  });
});

test("user with no engagement sees the empty message", async ({ page }) => {
  await page.goto(`/users/${EMPTY_USER_ID}/journey`);
  await expect(page.getByTestId("journey-empty")).toHaveText("This user is not enrolled in any engagement.");
});
