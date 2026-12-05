import { describe, expect, it } from "vitest";
import type { UserJourneyEngagement, UserJourneyLine, UserJourneyStep } from "../../lib/api";
import {
  defaultOpenEngagementId,
  defaultSelectedStep,
  engagementSubtitleParts,
  formatJourneyDate,
  formatJourneyTime,
  lineRightText,
} from "./userJourneyUtils";

const step = (state: UserJourneyStep["state"]): UserJourneyStep => ({ name: state, state, done: 0, total: 1, lines: [] });

function engagement(id: number, status: "completed" | "in_progress" | null): UserJourneyEngagement {
  return {
    engagement_id: id,
    engagement_name: null,
    engagement_code: `E${id}`,
    engagement_type: "bio_ai",
    engagement_type_name: "BioAI",
    engagement_status: "running",
    combination: { engagement_type: "bio_ai", blood_collection_type: null, payment_type: null, consultation_mode: null },
    summary: { booked_at: null, collection_date: null, consultation_date: null, consultation_slot: null },
    journey: status ? { name: "x", key: "k", status, steps: [] } : null,
    unsupported_reason: status ? null : "no type",
  };
}

describe("userJourneyUtils", () => {
  it("formats times in IST like '3 Nov, 08:40'", () => {
    expect(formatJourneyTime("2026-11-03T03:10:00Z")).toBe("3 Nov, 08:40");
    expect(formatJourneyTime("not a date")).toBe("--");
  });

  it("formats date-only values without shifting the day", () => {
    expect(formatJourneyDate("2026-09-24")).toBe("24 Sep 2026");
    expect(formatJourneyDate("2026-09-21T20:00:00Z")).toBe("22 Sep 2026"); // 01:30 IST next day
  });

  it("right-hand text by type", () => {
    const base: Omit<UserJourneyLine, "right"> = { key: "k", kind: "timestamp", state: "done", text: "t", reason: null };
    expect(lineRightText({ ...base, right: { type: "time", value: "2026-11-03T03:10:00Z" } })).toBe("3 Nov, 08:40");
    expect(lineRightText({ ...base, right: { type: "date", value: "2026-10-02" } })).toBe("2 Oct 2026");
    expect(lineRightText({ ...base, right: { type: "done" } })).toBe("Done");
    expect(lineRightText({ ...base, right: { type: "none" } })).toBe("--");
  });

  it("opens the first engagement whose journey is not completed", () => {
    expect(defaultOpenEngagementId([engagement(1, null), engagement(2, "completed"), engagement(3, "in_progress")])).toBe(3);
    expect(defaultOpenEngagementId([engagement(2, "completed")])).toBeNull();
  });

  it("selects the first step that is not completed, none on a completed journey", () => {
    expect(defaultSelectedStep([step("completed"), step("failed"), step("pending")])).toBe(1);
    expect(defaultSelectedStep([step("completed"), step("completed")])).toBeNull();
  });

  it("subtitle leaves out parts with no data", () => {
    const e = engagement(7, "in_progress");
    expect(engagementSubtitleParts(e)).toEqual(["E7"]);
    e.summary = { booked_at: "2026-09-22T04:30:00Z", collection_date: "2026-09-24", consultation_date: "2026-10-02", consultation_slot: "4:30 PM" };
    expect(engagementSubtitleParts(e)).toEqual([
      "E7",
      "Booked 22 Sep 2026",
      "Collection: 24 Sep 2026",
      "Consultation: 2 Oct 2026, 4:30 PM",
    ]);
  });
});
