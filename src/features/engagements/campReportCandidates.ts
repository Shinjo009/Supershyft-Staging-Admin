import type { CampListItem } from "../../lib/api";

/** Camps this close to the engagement's start date are suggested first. */
const NEAR_DAYS = 62;

function daysBetween(a: string, b: string): number {
  const ms = Math.abs(new Date(`${a.slice(0, 10)}T00:00:00`).getTime() - new Date(`${b.slice(0, 10)}T00:00:00`).getTime());
  return Math.round(ms / 86_400_000);
}

export type CampReportCandidate = CampListItem & { gapDays: number; near: boolean };

/**
 * Other camps of the same organisation that already have a report, closest first:
 * within ±2 months of this engagement, then the rest of the same year.
 */
export function pickCampReportCandidates(
  camps: CampListItem[],
  ownCampNo: number | null | undefined,
  startDate: string,
): CampReportCandidate[] {
  const year = Number(startDate.slice(0, 4));
  return camps
    .filter((c) => c.camp_no !== ownCampNo && c.report_initialized)
    .map((c) => {
      const gapDays = c.start_date ? daysBetween(c.start_date, startDate) : Number.POSITIVE_INFINITY;
      return { ...c, gapDays, near: gapDays <= NEAR_DAYS };
    })
    .filter((c) => c.near || c.year === year)
    .sort((a, b) => a.gapDays - b.gapDays);
}

