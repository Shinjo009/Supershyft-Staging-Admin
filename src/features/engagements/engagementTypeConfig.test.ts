import { describe, expect, it } from "vitest";
import type { SlotDetail } from "../../lib/api";
import { formatScheduleSummaryOneLine, needsScheduleStep, summarizeSlotDetail } from "./engagementTypeConfig";

describe("engagementTypeConfig", () => {
  it("needsScheduleStep is false for home collection and online consult without intent", () => {
    expect(
      needsScheduleStep("blood_test", "home_collection", "online", {
        configureBlood: false,
        configureConsult: false,
      })
    ).toBe(false);
  });

  it("formats schedule summary one line", () => {
    const slotDetail = {
      blood_collection: {
        "2026-06-01": { is_enable: true, cabins: [{ cabin_key: "c1" }, { cabin_key: "c2" }] },
      },
    } as unknown as SlotDetail;
    const summary = summarizeSlotDetail(slotDetail);
    expect(formatScheduleSummaryOneLine(summary)).toBe("1 date, 2 cabins");
  });
});