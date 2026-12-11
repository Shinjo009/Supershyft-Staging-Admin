import type {
  UserJourneyEngagement,
  UserJourneyLine,
  UserJourneyStatus,
  UserJourneyStep,
  UserJourneyStepState,
} from "../../lib/api";

const IST = "Asia/Kolkata";
// Fixed names: locale data differs between engines (e.g. "Sept" vs "Sep" for en-GB).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(d: Date, timeZone: string) {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).formatToParts(d)) {
    out[p.type] = p.value;
  }
  return {
    day: Number(out.day),
    month: MONTHS[Number(out.month) - 1],
    year: out.year,
    time: `${out.hour}:${out.minute}`,
  };
}

/** "3 Nov, 08:40" in IST (spec 4.4). */
export function formatJourneyTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  const p = parts(d, IST);
  return `${p.day} ${p.month}, ${p.time}`;
}

/** "22 Sep 2026" for a date-only value (YYYY-MM-DD) or a timestamp (shown in IST). */
export function formatJourneyDate(value: string): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = dateOnly ? new Date(`${value}T00:00:00Z`) : new Date(value);
  if (Number.isNaN(d.getTime())) return "--";
  const p = parts(d, dateOnly ? "UTC" : IST);
  return `${p.day} ${p.month} ${p.year}`;
}

export function lineRightText(line: UserJourneyLine): string {
  const right = line.right;
  if (right.type === "time") return formatJourneyTime(right.value);
  if (right.type === "date") return formatJourneyDate(right.value);
  if (right.type === "done") return "Done";
  return "--";
}

export const STEP_STATE_LABEL: Record<UserJourneyStepState, string> = {
  completed: "Completed",
  in_progress: "In progress",
  pending: "Pending",
  failed: "Failed",
};

export const JOURNEY_STATUS_LABEL: Record<UserJourneyStatus, string> = {
  completed: "Completed",
  needs_attention: "Needs attention",
  in_progress: "In progress",
  not_started: "Not started",
};

/** Index of the engagement row to open on load: the first whose journey is not Completed. */
export function defaultOpenEngagementId(engagements: UserJourneyEngagement[]): number | null {
  const first = engagements.find((e) => e.journey && e.journey.status !== "completed");
  return first ? first.engagement_id : null;
}

/** Step whose card is shown when a row opens: the first not Completed (none on a completed journey). */
export function defaultSelectedStep(steps: UserJourneyStep[]): number | null {
  const idx = steps.findIndex((s) => s.state !== "completed");
  return idx === -1 ? null : idx;
}

/** Row line 2: code . Booked {date} . Collection: {date} . Consultation: {date, time}; parts without data are left out. */
export function engagementSubtitleParts(e: UserJourneyEngagement): string[] {
  const parts: string[] = [];
  if (e.engagement_code) parts.push(e.engagement_code);
  if (e.summary.booked_at) parts.push(`Booked ${formatJourneyDate(e.summary.booked_at)}`);
  if (e.summary.collection_date) parts.push(`Collection: ${formatJourneyDate(e.summary.collection_date)}`);
  if (e.summary.consultation_date) {
    const slot = e.summary.consultation_slot ? `, ${e.summary.consultation_slot}` : "";
    parts.push(`Consultation: ${formatJourneyDate(e.summary.consultation_date)}${slot}`);
  }
  return parts;
}
