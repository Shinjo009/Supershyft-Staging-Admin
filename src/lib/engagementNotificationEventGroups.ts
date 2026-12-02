export type EngagementNotificationSectionId =
  | "before_test"
  | "day_of_collection"
  | "reports"
  | "consultations"
  | "payments"
  | "other";

export const ENGAGEMENT_NOTIFICATION_SECTION_ORDER: {
  id: EngagementNotificationSectionId;
  label: string;
}[] = [
  { id: "before_test", label: "Before the test" },
  { id: "day_of_collection", label: "Day of collection" },
  { id: "reports", label: "Reports" },
  { id: "consultations", label: "Consultations" },
  { id: "payments", label: "Payments" },
  { id: "other", label: "Other" },
];

function sectionForEventCode(eventCode: string): EngagementNotificationSectionId {
  const code = eventCode.trim().toLowerCase();
  if (code.startsWith("reminders.pretest") || code.startsWith("reminders.questionnaire")) {
    return "before_test";
  }
  if (code.startsWith("bookings.blood_test.")) {
    return "day_of_collection";
  }
  if (code.startsWith("reminders.booking_guide")) {
    return "day_of_collection";
  }
  if (code.startsWith("reports.")) {
    return "reports";
  }
  if (code.startsWith("reminders.consultation") || code.startsWith("bookings.consultation.")) {
    return "consultations";
  }
  if (code.startsWith("payments.")) {
    return "payments";
  }
  return "other";
}

export function groupEngagementNotificationEventCodes<T extends { event_code: string }>(
  events: T[]
): Map<EngagementNotificationSectionId, T[]> {
  const buckets = new Map<EngagementNotificationSectionId, T[]>();
  for (const { id } of ENGAGEMENT_NOTIFICATION_SECTION_ORDER) {
    buckets.set(id, []);
  }
  for (const event of events) {
    const section = sectionForEventCode(event.event_code);
    buckets.get(section)!.push(event);
  }
  return buckets;
}