import { describe, expect, it } from "vitest";
import {
  isParticipantUnpaid,
  partitionEligibleParticipants,
  paymentSkipSummaryLine,
  PARTICIPANT_UNPAID_TOOLTIP,
} from "./participantPaid";
import type { Participant } from "./api";

function p(partial: Partial<Participant> & { user_id: number }): Participant {
  return partial as Participant;
}

describe("participantPaid", () => {
  it("exports tooltip copy", () => {
    expect(PARTICIPANT_UNPAID_TOOLTIP).toContain("Payment pending");
  });

  describe("isParticipantUnpaid", () => {
    it("returns false for paid_by_group even when paid is false", () => {
      expect(isParticipantUnpaid("paid_by_group", p({ user_id: 1, paid: false }))).toBe(false);
    });

    it("returns true only for paid_by_patient and paid === false", () => {
      expect(isParticipantUnpaid("paid_by_patient", p({ user_id: 1, paid: false }))).toBe(true);
      expect(isParticipantUnpaid("paid_by_patient", p({ user_id: 1, paid: true }))).toBe(false);
    });

    it("treats null/undefined paid as not unpaid", () => {
      expect(isParticipantUnpaid("paid_by_patient", p({ user_id: 1, paid: null }))).toBe(false);
      expect(isParticipantUnpaid("paid_by_patient", p({ user_id: 1 }))).toBe(false);
    });
  });

  describe("partitionEligibleParticipants", () => {
    it("partitions and counts skipped unpaid", () => {
      const participants = [
        p({ user_id: 1, paid: true }),
        p({ user_id: 2, paid: false }),
        p({ user_id: 3, paid: false }),
      ];
      const { eligible, skippedCount } = partitionEligibleParticipants(
        "paid_by_patient",
        participants
      );
      expect(eligible.map((x) => x.user_id)).toEqual([1]);
      expect(skippedCount).toBe(2);
    });

    it("keeps all for paid_by_group", () => {
      const participants = [p({ user_id: 1, paid: false }), p({ user_id: 2, paid: false })];
      const { eligible, skippedCount } = partitionEligibleParticipants(
        "paid_by_group",
        participants
      );
      expect(eligible).toHaveLength(2);
      expect(skippedCount).toBe(0);
    });
  });

  describe("paymentSkipSummaryLine", () => {
    it("returns null when zero", () => {
      expect(paymentSkipSummaryLine(0)).toBeNull();
    });
    it("formats skip line", () => {
      expect(paymentSkipSummaryLine(3)).toBe("3 skipped (payment pending)");
    });
  });
});