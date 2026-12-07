import type {
  CampJourneyHeader,
  CampJourneyRight,
  CampJourneyStatus,
  CampJourneyStep,
} from "../../lib/api";
import type { JourneyStepState } from "../journey/JourneyStepTracker";
import { formatJourneyDate, formatJourneyTime } from "../users/userJourneyUtils";

/** The Camp Journey tab exists only for B2B camps: an organization and camp collection. */
export function isCampJourneyEngagement(e: {
  organization_id?: number | null;
  blood_collection_type?: string | null;
}): boolean {
  return e.organization_id != null && String(e.blood_collection_type ?? "") === "camp_collection";
}

export const CAMP_STEP_STATE_LABEL: Record<JourneyStepState, string> = {
  completed: "Completed",
  in_progress: "In progress",
  pending: "Not started",
  failed: "Failed",
};

export const CAMP_JOURNEY_STATUS_LABEL: Record<CampJourneyStatus, string> = {
  completed: "Completed",
  in_progress: "In progress",
  not_started: "Not started",
};

const NUMBER = new Intl.NumberFormat("en-IN");

export function formatCount(n: number): string {
  return NUMBER.format(n);
}

/** Right side text of a line. Counts are "n / d" only: the camp journey never shows percentages. */
export function campRightText(right: CampJourneyRight): string {
  switch (right.type) {
    case "count":
      return `${formatCount(right.n)} / ${formatCount(right.d)}`;
    case "number":
      return formatCount(right.n);
    case "messages":
      return `${formatCount(right.sent)} sent`;
    case "time":
      return formatJourneyTime(right.value);
    case "date":
      return formatJourneyDate(right.value);
    case "done":
      return "Done";
    default:
      return ""; // nothing to add on the right (the icon already says "not yet")
  }
}

/** Step shown when the tab opens: the first not Completed, else the last step (Closure). */
export function defaultCampStep(steps: CampJourneyStep[]): number | null {
  if (steps.length === 0) return null;
  const idx = steps.findIndex((s) => s.state !== "completed");
  return idx === -1 ? steps.length - 1 : idx;
}

const PAYMENT_LABEL: Record<string, string> = {
  paid_by_group: "Paid by company",
  paid_by_patient: "Paid by participant",
};

/** Chips under the tab title: type, collection, payment and (if offered) consultation mode. */
export function campHeaderChips(h: CampJourneyHeader): string[] {
  const chips: string[] = [];
  if (h.engagement_type_name) chips.push(h.engagement_type_name);
  chips.push("Camp collection");
  if (h.payment_type) chips.push(PAYMENT_LABEL[h.payment_type] ?? h.payment_type);
  if (h.offers_consultation && h.consultation_mode) {
    const mode = h.consultation_mode.charAt(0).toUpperCase() + h.consultation_mode.slice(1);
    chips.push(`${mode} consultation`);
  }
  return chips;
}
