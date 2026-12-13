import type { EngagementCreate, EngagementKind } from "../../lib/api";
import {
  formatBloodCollectionLabel,
  formatConsultationModeLabel,
  getScheduleStepLabel,
  needsScheduleStep,
  summarizeSlotDetail,
  type ScheduleIntent,
} from "./engagementTypeConfig";
import {
  diagnosticProviderDisplayName,
  type ResolvedDiagnosticProviders,
} from "./engagementProviderRules";
import type { EngagementFormStepKey } from "./EngagementFormModal";

const cardClass = "rounded-xl border border-zinc-200 p-4 space-y-2";

type Props = {
  formData: EngagementCreate;
  selectedTypeLabel: string | null;
  organizationName?: string | null;
  needsBlood?: boolean;
  packageLabels: { single?: string; male?: string; female?: string };
  providers: ResolvedDiagnosticProviders;
  scheduleIntent: ScheduleIntent;
  selectedTypeCode: EngagementKind | null;
  notificationSummary: { on: number; total: number } | null;
  blockingErrors: string[];
  steps: { key: EngagementFormStepKey; label: string }[];
  onEditStep: (key: EngagementFormStepKey) => void;
};

function formatScheduleSummaryLine(
  slotDetail: EngagementCreate["slot_detail"],
  selectedTypeCode: EngagementKind | null,
  bloodMode: string | null | undefined,
  consultationMode: string | null | undefined
): string {
  const summary = summarizeSlotDetail(slotDetail);
  const bits: string[] = [];
  if (summary.bloodDates > 0) {
    bits.push(
      `${summary.bloodDates} date${summary.bloodDates === 1 ? "" : "s"}, ${summary.bloodCabins} cabin${
        summary.bloodCabins === 1 ? "" : "s"
      } (blood)`
    );
  }
  if (summary.consultDates > 0) {
    bits.push(
      `${summary.consultDates} date${summary.consultDates === 1 ? "" : "s"}, ${summary.consultCabins} cabin${
        summary.consultCabins === 1 ? "" : "s"
      } (consultation)`
    );
  }
  if (bits.length > 0) return bits.join(" · ");
  const label = getScheduleStepLabel(selectedTypeCode, bloodMode, consultationMode);
  return `No ${label.toLowerCase()} configured yet`;
}

function ReviewField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className="text-zinc-900">{value}</dd>
    </div>
  );
}

export function EngagementWizardReviewStep({
  formData,
  selectedTypeLabel,
  organizationName,
  needsBlood,
  packageLabels,
  providers,
  scheduleIntent,
  selectedTypeCode,
  notificationSummary,
  blockingErrors,
  steps,
  onEditStep,
}: Props) {
  const showSchedule = needsScheduleStep(
    selectedTypeCode,
    formData.blood_collection_type,
    formData.consultation_mode,
    scheduleIntent
  );

  const EditLink = ({ step }: { step: EngagementFormStepKey }) => {
    if (!steps.some((s) => s.key === step)) return null;
    return (
      <button
        type="button"
        onClick={() => onEditStep(step)}
        className="text-sm font-medium text-zinc-700 hover:text-zinc-900 underline-offset-2 hover:underline"
        data-testid={`engagement-review-edit-${step}`}
      >
        Edit
      </button>
    );
  };

  return (
    <div className="space-y-4" data-testid="engagement-wizard-review">
      {blockingErrors.length > 0 ? (
        <div
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          data-testid="engagement-review-blocking-errors"
        >
          <p className="font-medium">Fix before finishing:</p>
          <ul className="list-disc pl-5 mt-1">
            {blockingErrors.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="text-sm text-zinc-600">
        Everything below is already saved. You can go back to any step to change details.
      </p>

      <section className={cardClass}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-900">Basics</h3>
          <EditLink step="basics" />
        </div>
        <dl className="text-sm text-zinc-700 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
          <ReviewField label="Type" value={selectedTypeLabel ?? "—"} />
          <ReviewField label="Name" value={formData.engagement_name?.trim() || "—"} />
          <ReviewField label="Code" value={formData.engagement_code?.trim() || "(auto-generated)"} />
          <ReviewField
            label="Organisation"
            value={organizationName || (formData.organization_id ? `#${formData.organization_id}` : "None (public)")}
          />
          <ReviewField label="Start" value={formData.start_date || "—"} />
          <ReviewField label="End" value={formData.end_date || "—"} />
        </dl>
      </section>

      <section className={cardClass}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-900">Location</h3>
          <EditLink step="location" />
        </div>
        <dl className="text-sm text-zinc-700 space-y-1">
          <ReviewField label="Address" value={formData.address?.trim() || "—"} />
          <ReviewField
            label="City / Pincode"
            value={`${formData.city?.trim() || "—"} · ${formData.pincode?.trim() || "—"}`}
          />
        </dl>
      </section>

      <section className={cardClass}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-900">Offerings</h3>
          <EditLink step="offerings" />
        </div>
        <dl className="text-sm text-zinc-700 space-y-1">
          {packageLabels.single ? (
            <ReviewField label="Diagnostic package" value={packageLabels.single} />
          ) : null}
          {packageLabels.male ? <ReviewField label="Male package" value={packageLabels.male} /> : null}
          {packageLabels.female ? <ReviewField label="Female package" value={packageLabels.female} /> : null}
          {providers.primary !== "other" ? (
            <ReviewField label="Lab partner" value={diagnosticProviderDisplayName(providers.primary)} />
          ) : null}
          {needsBlood !== false ? (
            <ReviewField
              label="Blood collection"
              value={formatBloodCollectionLabel(formData.blood_collection_type)}
            />
          ) : null}
          {formData.blood_collection_type === "camp_collection" && providers.primary === "healthians" ? (
            <ReviewField
              label="Healthians camp ID"
              value={formData.external_camp_id ? String(formData.external_camp_id) : "Not added yet — needed before camp day"}
            />
          ) : null}
          {formData.consultation_mode ? (
            <ReviewField
              label="Consultation"
              value={formatConsultationModeLabel(formData.consultation_mode)}
            />
          ) : null}
          <ReviewField
            label="Payment"
            value={formData.payment_type === "paid_by_patient" ? "Participant pays" : "Organisation pays"}
          />
          {needsBlood !== false && formData.blood_collection_type !== "camp_collection" ? (
            <ReviewField label="Auto booking" value={formData.auto_booking ? "On" : "Off"} />
          ) : null}
        </dl>
      </section>

      {showSchedule ? (
        <section className={cardClass}>
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-900">Schedule</h3>
            <EditLink step="schedule" />
          </div>
          <p className="text-sm text-zinc-700">
            {formatScheduleSummaryLine(
              formData.slot_detail,
              selectedTypeCode,
              formData.blood_collection_type,
              formData.consultation_mode
            )}
          </p>
        </section>
      ) : null}

      <section className={cardClass}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-900">Notifications</h3>
          <EditLink step="notifications" />
        </div>
        <p className="text-sm text-zinc-700">
          {notificationSummary
            ? `${notificationSummary.on} of ${notificationSummary.total} messages on`
            : "Open notifications to see message settings"}
        </p>
      </section>
    </div>
  );
}