import { describe, expect, it } from "vitest";
import { applyPushResponse, formatSkipReasons, type PushQuestionnairesBatchResult } from "./pushQuestionnairesBatch";

const empty = (): PushQuestionnairesBatchResult => ({
  pushed: 0,
  skipped: 0,
  errors: 0,
  errorMessages: [],
  skipReasons: {},
});

describe("applyPushResponse", () => {
  it("surfaces rejected sections as errors, including partial pushes", () => {
    const acc = empty();
    applyPushResponse(acc, 11, {
      pushed: 0,
      skipped: 0,
      errors: 1,
      details: [{ assessment_instance_id: 11, pushed: false, reason: "section_errors", section_errors: ["vitals"] }],
    });
    applyPushResponse(acc, 12, {
      pushed: 1,
      details: [{ assessment_instance_id: 12, pushed: true, section_errors: ["diet-lifestyle-parameters"] }],
    });
    expect(acc.errors).toBe(1);
    expect(acc.pushed).toBe(1);
    expect(acc.errorMessages).toEqual([
      "#11: MetSights rejected vitals",
      "#12: MetSights rejected diet-lifestyle-parameters",
    ]);
    expect(acc.skipReasons).toEqual({});
  });

  it("counts skip reasons", () => {
    const acc = empty();
    applyPushResponse(acc, 1, { skipped: 1, details: [{ pushed: false, reason: "no_responses" }] });
    applyPushResponse(acc, 2, { skipped: 1, details: [{ pushed: false, reason: "no_responses" }] });
    expect(acc.skipped).toBe(2);
    expect(formatSkipReasons(acc.skipReasons)).toBe("no responses ×2");
  });
});
