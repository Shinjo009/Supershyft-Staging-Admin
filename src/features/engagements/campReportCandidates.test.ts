import { describe, expect, it } from "vitest";
import type { CampListItem } from "../../lib/api";
import { pickCampReportCandidates } from "./campReportCandidates";

const camp = (camp_no: number, start_date: string, report_initialized = true): CampListItem => ({
  camp_no,
  camp_name: `Camp ${camp_no}`,
  start_date,
  year: Number(start_date.slice(0, 4)),
  organization_id: 1,
  organization_name: "Org",
  organization_logo: null,
  engagement_ids: [1],
  report_initialized,
  departments: { count: 0, departments: [] },
  cities: { count: 0, cities: [] },
});

describe("pickCampReportCandidates", () => {
  it("keeps camps with a report within 2 months or the same year, closest first, excluding its own", () => {
    const out = pickCampReportCandidates(
      [
        camp(1, "2026-03-01"), // own
        camp(2, "2026-04-15"), // 45 days → near
        camp(3, "2026-11-20"), // same year, far
        camp(4, "2025-02-01"), // other year, far → dropped
        camp(5, "2026-03-10", false), // no report → dropped
        camp(6, "2026-02-20"), // 9 days → nearest
      ],
      1,
      "2026-03-01",
    );
    expect(out.map((c) => c.camp_no)).toEqual([6, 2, 3]);
    expect(out[0].near).toBe(true);
    expect(out[2].near).toBe(false);
  });

  it("includes a near camp across the year boundary", () => {
    const out = pickCampReportCandidates([camp(9, "2025-12-20")], null, "2026-01-10");
    expect(out.map((c) => c.camp_no)).toEqual([9]);
  });
});
