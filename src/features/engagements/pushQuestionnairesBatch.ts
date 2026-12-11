import {
  engagementAssessmentPackagesApi,
  getApiErrorDetails,
  type EngagementAssessmentInstanceRow,
} from "../../lib/api";

export type PushQuestionnairesBatchResult = {
  pushed: number;
  skipped: number;
  errors: number;
  errorMessages: string[];
  /** Why instances were skipped, with counts (e.g. "no_responses" -> 4). */
  skipReasons: Record<string, number>;
};

const MAX_ERROR_MESSAGES = 5;

type PushDetail = {
  assessment_instance_id?: number;
  pushed?: boolean;
  reason?: string;
  section_errors?: string[];
};

/** Fold one per-instance push response into the running totals (exported for tests). */
export function applyPushResponse(
  acc: PushQuestionnairesBatchResult,
  instanceId: number,
  data: { pushed?: number; skipped?: number; errors?: number; details?: unknown[] }
): void {
  acc.pushed += data.pushed ?? 0;
  acc.skipped += data.skipped ?? 0;
  acc.errors += data.errors ?? 0;
  for (const raw of data.details ?? []) {
    const d = (raw ?? {}) as PushDetail;
    const id = d.assessment_instance_id ?? instanceId;
    const sectionErrors = Array.isArray(d.section_errors) ? d.section_errors : [];
    if (sectionErrors.length > 0 && acc.errorMessages.length < MAX_ERROR_MESSAGES) {
      // Also for partial pushes: some sections went through, these did not.
      acc.errorMessages.push(`#${id}: MetSights rejected ${sectionErrors.join(", ")}`);
    }
    if (!d.pushed && sectionErrors.length === 0) {
      const reason = d.reason || "nothing to push";
      acc.skipReasons[reason] = (acc.skipReasons[reason] ?? 0) + 1;
    }
  }
}

/** "no_responses ×4 · no_metsights_record_id ×1" */
export function formatSkipReasons(reasons: Record<string, number>): string {
  return Object.entries(reasons)
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => `${reason.replace(/_/g, " ")} ×${count}`)
    .join(" · ");
}

export type PushQuestionnairesBatchProgress = {
  current: number;
  total: number;
};

export async function runPushQuestionnairesBatch({
  engagementId,
  packageId,
  categories,
  instances,
  onProgress,
}: {
  engagementId: number;
  packageId: number;
  categories: string[];
  instances: EngagementAssessmentInstanceRow[];
  onProgress?: (progress: PushQuestionnairesBatchProgress) => void;
}): Promise<PushQuestionnairesBatchResult> {
  const total = instances.length;
  const acc: PushQuestionnairesBatchResult = {
    pushed: 0,
    skipped: 0,
    errors: 0,
    errorMessages: [],
    skipReasons: {},
  };

  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i];
    onProgress?.({ current: i + 1, total });
    try {
      const res = await engagementAssessmentPackagesApi.pushQuestionnaires(
        engagementId,
        packageId,
        inst.assessment_instance_id,
        categories
      );
      applyPushResponse(acc, inst.assessment_instance_id, res.data.data);
    } catch (err) {
      // A 422 here is a request/config problem (e.g. bad categories), not a participant to skip (JRN-8).
      const details = getApiErrorDetails(err);
      acc.errors += 1;
      if (acc.errorMessages.length < MAX_ERROR_MESSAGES) {
        acc.errorMessages.push(`#${inst.assessment_instance_id}: ${details.message}`);
      }
    }
  }

  return acc;
}

export async function fetchInstancesForPush({
  engagementId,
  packageId,
  userIds,
}: {
  engagementId: number;
  packageId: number;
  userIds?: Set<number>;
}): Promise<EngagementAssessmentInstanceRow[]> {
  const listRes = await engagementAssessmentPackagesApi.listInstances(
    engagementId,
    packageId
  );
  const instances = listRes.data.data ?? [];
  if (userIds == null) {
    return instances;
  }
  return instances.filter((inst) => userIds.has(inst.user_id));
}
