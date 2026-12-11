import { describe, expect, it } from "vitest";
import type { CampJourneyHeader, CampJourneyStep } from "../../lib/api";
import {
  campHeaderChips,
  campRightText,
  defaultCampStep,
  formatCount,
  isCampJourneyEngagement,
} from "./campJourneyUtils";

const step = (key: string, state: CampJourneyStep["state"]): CampJourneyStep => ({
  key, name: key, subtitle: null, state, done: 0, total: 1, lines: [],
});

const header: CampJourneyHeader = {
  engagement_id: 1, name: "Camp", code: "C1", status: "running", organization: "Org", city: "Mumbai",
  start_date: "2026-11-19", end_date: "2026-11-22", camp_no: 1, engagement_type: "bio_ai_with_consultation",
  engagement_type_name: "BioAI with Consultation", payment_type: "paid_by_group", consultation_mode: "offline",
  participants: 252, offers_consultation: true, offers_bio_ai: true,
};

describe("isCampJourneyEngagement", () => {
  it("needs an organization and camp collection", () => {
    expect(isCampJourneyEngagement({ organization_id: 6, blood_collection_type: "camp_collection" })).toBe(true);
    expect(isCampJourneyEngagement({ organization_id: null, blood_collection_type: "camp_collection" })).toBe(false);
    expect(isCampJourneyEngagement({ organization_id: 6, blood_collection_type: "home_collection" })).toBe(false);
    expect(isCampJourneyEngagement({ organization_id: 6 })).toBe(false);
  });
});

describe("campRightText", () => {
  it("shows counts without percentages", () => {
    const text = campRightText({ type: "count", n: 1486, d: 1500 });
    expect(text).toBe("1,486 / 1,500");
    expect(text).not.toContain("%");
  });
  it("formats the other kinds", () => {
    expect(campRightText({ type: "messages", sent: 82 })).toBe("82 sent");
    expect(campRightText({ type: "number", n: 1486 })).toBe("1,486");
    expect(campRightText({ type: "time", value: "2026-11-05T08:39:31+00:00" })).toBe("5 Nov, 14:09");
    expect(campRightText({ type: "date", value: "2026-11-30" })).toBe("30 Nov 2026");
    expect(campRightText({ type: "done" })).toBe("Done");
    expect(campRightText({ type: "none" })).toBe("");
  });
});

describe("defaultCampStep", () => {
  it("opens the first step that is not completed", () => {
    expect(defaultCampStep([step("a", "completed"), step("b", "in_progress"), step("c", "pending")])).toBe(1);
  });
  it("opens Closure (the last step) when everything is completed", () => {
    expect(defaultCampStep([step("a", "completed"), step("closure", "completed")])).toBe(1);
  });
  it("handles no steps", () => {
    expect(defaultCampStep([])).toBeNull();
  });
});

describe("campHeaderChips", () => {
  it("lists type, collection, payment and consultation", () => {
    expect(campHeaderChips(header)).toEqual([
      "BioAI with Consultation", "Camp collection", "Paid by company", "Offline consultation",
    ]);
  });
  it("leaves consultation out when the type does not offer it", () => {
    expect(campHeaderChips({ ...header, offers_consultation: false })).not.toContain("Offline consultation");
  });
  it("groups numbers the Indian way", () => {
    expect(formatCount(123456)).toBe("1,23,456");
  });
});
