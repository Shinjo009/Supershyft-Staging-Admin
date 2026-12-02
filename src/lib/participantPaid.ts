import type { EngagementPaymentType, Participant } from "./api";

export const PARTICIPANT_UNPAID_TOOLTIP =
  "Payment pending. Mark as paid to enable this.";

type PaidParticipantSlice = Pick<Participant, "paid"> | { paid?: boolean | null } | null | undefined;

export function isParticipantUnpaid(
  engagementPaymentType: EngagementPaymentType | string | null | undefined,
  participant: PaidParticipantSlice
): boolean {
  if ((engagementPaymentType ?? "").toLowerCase() !== "paid_by_patient") {
    return false;
  }
  if (participant == null) {
    return false;
  }
  if (participant.paid == null) {
    return false;
  }
  return participant.paid === false;
}

export function partitionEligibleParticipants(
  engagementPaymentType: EngagementPaymentType | string | null | undefined,
  participants: Participant[]
): { eligible: Participant[]; skippedCount: number } {
  const eligible: Participant[] = [];
  let skippedCount = 0;
  for (const participant of participants) {
    if (isParticipantUnpaid(engagementPaymentType, participant)) {
      skippedCount += 1;
    } else {
      eligible.push(participant);
    }
  }
  return { eligible, skippedCount };
}

export function paymentSkipSummaryLine(skippedCount: number): string | null {
  if (skippedCount <= 0) return null;
  return `${skippedCount} skipped (payment pending)`;
}

export function filterUserIdsByPayment(
  engagementPaymentType: EngagementPaymentType | string | null | undefined,
  userIds: number[],
  paidByUserId: Map<number, boolean | null | undefined>
): { eligibleUserIds: number[]; skippedCount: number } {
  let skippedCount = 0;
  const eligibleUserIds: number[] = [];
  for (const id of userIds) {
    if (isParticipantUnpaid(engagementPaymentType, { paid: paidByUserId.get(id) })) {
      skippedCount += 1;
    } else {
      eligibleUserIds.push(id);
    }
  }
  return { eligibleUserIds, skippedCount };
}