import { describe, expect, it } from "vitest";
import { copyCabinsToDates, createEmptyCabin, getCabinsForDate, upsertCabin, emptySlotDetail } from "./slotDetailUtils";

describe("copyCabinsToDates", () => {
  it("copies to empty days only, with unique keys", () => {
    const cabin = { ...createEmptyCabin("blood_collection"), cabin_name: "Cabin A", cabin_key: "cabin_a" };
    let sd = upsertCabin(emptySlotDetail(), "blood_collection", "2026-05-01", cabin);
    const other = { ...createEmptyCabin("blood_collection"), cabin_name: "Other", cabin_key: "other" };
    sd = upsertCabin(sd, "blood_collection", "2026-05-03", other);

    const { next, copiedDays } = copyCabinsToDates(sd, "blood_collection", "2026-05-01", [
      "2026-05-01",
      "2026-05-02",
      "2026-05-03",
    ]);
    expect(copiedDays).toBe(1);
    const copied = getCabinsForDate(next, "blood_collection", "2026-05-02");
    expect(copied).toHaveLength(1);
    expect(copied[0].cabin_name).toBe("Cabin A");
    expect(copied[0].cabin_key).not.toBe("cabin_a");
    expect(getCabinsForDate(next, "blood_collection", "2026-05-03").map((c) => c.cabin_key)).toEqual(["other"]);
  });
});
