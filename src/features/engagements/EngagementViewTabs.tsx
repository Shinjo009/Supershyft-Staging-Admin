import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { usePermissions } from "../../contexts/PermissionContext";
import { EntityLink, entityPath } from "../../shared/ui/links";
import { getTypeConfig } from "./engagementTypeConfig";
import { diagnosticProviderDisplayName, providerFromPackageId } from "./engagementProviderRules";
import {
  Check,
  ChevronRight,
  ExternalLink,
  Loader2,
  MapPin,
} from "lucide-react";
import type {
  AssessmentPackage,
  ChecklistReadiness,
  DiagnosticPackageBootstrapOption,
  Engagement,
  EngagementDataCompletenessResponse,
  EngagementTypeItem,
  NotificationServiceItem,
} from "../../lib/api";
import {
  engagementDataCompletenessApi,
  engagementTypesApi,
  getApiError,
} from "../../lib/api";
import { EngagementNotificationSetupPanel } from "./EngagementNotificationSetupPanel";
import { ConsoleUrlActions } from "./consoleUrlActions";
import { CampOverviewMetrics } from "./CampOverviewMetrics";
import { EngagementBookingSummaryCards } from "./EngagementBookingSummary";
import {
  formatBloodCollectionLabel,
  formatConsultationModeLabel,
  summarizeSlotDetail,
} from "./engagementTypeConfig";
import { Field, formatEngagementStatusLabel, isB2BEngagement } from "./engagementViewShared";

type SharedProps = {
  engagement: Engagement;
  orgName: string;
  assessmentPackages: AssessmentPackage[];
  diagnosticPackages: DiagnosticPackageBootstrapOption[];
  notificationServiceLabel: (serviceKey: string | null | undefined) => string;
};

type OverviewProps = SharedProps & {
  typeLabel?: string;
  onManageChecklists?: () => void;
};

export function EngagementOverviewTab({
  engagement,
  orgName,
  typeLabel,
  assessmentPackages,
  diagnosticPackages,
  onManageChecklists,
  notificationServiceLabel,
}: OverviewProps) {
  const b2b = isB2BEngagement(engagement.organization_id);
  const [completeness, setCompleteness] = useState<EngagementDataCompletenessResponse | null>(null);
  const [completenessLoading, setCompletenessLoading] = useState(false);
  const [completenessError, setCompletenessError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Reset the previous engagement snapshot before loading the new one.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCompleteness(null);
    setCompletenessError(null);
    setCompletenessLoading(true);
    void engagementDataCompletenessApi
      .get(engagement.engagement_id)
      .then((res) => {
        if (!cancelled) setCompleteness(res.data.data);
      })
      .catch((err) => {
        if (!cancelled) setCompletenessError(getApiError(err));
      })
      .finally(() => {
        if (!cancelled) setCompletenessLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [engagement.engagement_id]);

  const coverageLine = useMemo(() => {
    if (!completeness || completeness.summary.total_participants === 0) return null;
    const s = completeness.summary;
    const bioValues = s.bio_ai_values ?? s.bio_ai_json;
    return [
      `Bookings ${s.with_booking_id}/${s.total_participants}`,
      `Blood report ${s.blood_report}/${s.total_participants}`,
      `Blood values ${s.blood_values}/${s.total_participants}`,
      `Bio AI report ${s.bio_ai_report}/${s.total_participants}`,
      `Bio AI values ${bioValues}/${s.total_participants}`,
      `Fitprint report ${s.fitprint_report ?? 0}/${s.total_participants}`,
      `Fitprint values ${s.fitprint_values ?? 0}/${s.total_participants}`,
      `Q ${s.questionnaire_filled}/${s.total_participants}`,
    ].join(" · ");
  }, [completeness]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
        <div className="text-xs font-medium text-zinc-500">At a glance</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
          <Field label="Status">{formatEngagementStatusLabel(engagement.status)}</Field>
          <Field label="Type">{typeLabel || engagement.engagement_type || "—"}</Field>
          <Field label="Organisation">{orgName}</Field>
          <Field label="City">{engagement.city ?? "—"}</Field>
          <Field label="Dates">
            {String(engagement.start_date ?? "—")} → {String(engagement.end_date ?? "—")}
          </Field>
          <Field label="Participants">{engagement.participant_count ?? 0}</Field>
          {b2b && engagement.camp_no != null ? (
            <Field label="Camp no">
              <EntityLink to={entityPath.camp(engagement.camp_no)} title="Open the camp (all its engagements and reports)">
                {String(engagement.camp_no)}
              </EntityLink>
            </Field>
          ) : null}
          <Field label="Blood collection">{formatBloodCollectionLabel(engagement.blood_collection_type)}</Field>
          <Field label="Consultation mode">{formatConsultationModeLabel(engagement.consultation_mode)}</Field>
        </div>
      </div>

      {b2b && engagement.blood_collection_type === "camp_collection" ? (
        <CampOverviewMetrics engagement={engagement} />
      ) : (
        <EngagementBookingSummaryCards engagementId={engagement.engagement_id} />
      )}

      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 font-medium">
            {engagement.engagement_code ?? "—"}
          </span>
          <span
            className={`inline-flex px-2 py-0.5 rounded-full font-medium ${
              b2b ? "bg-blue-100 text-blue-700" : "bg-violet-100 text-violet-700"
            }`}
          >
            {b2b ? "B2B" : "B2C"}
          </span>
          <span
            className={`inline-flex px-2 py-0.5 rounded-full font-medium ${
              (engagement.status ?? "").toLowerCase() === "running"
                ? "bg-emerald-100 text-emerald-700"
                : "bg-zinc-100 text-zinc-600"
            }`}
          >
            {formatEngagementStatusLabel(engagement.status)}
          </span>
        </div>

        <div>
          <div className="text-xs font-medium text-zinc-500 mb-1">Data completeness</div>
          {completenessLoading ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Loading…
            </div>
          ) : completenessError ? (
            <p className="text-xs text-red-600">{completenessError}</p>
          ) : coverageLine ? (
            <p className="text-xs text-zinc-700 tabular-nums">{coverageLine}</p>
          ) : (
            <p className="text-xs text-zinc-400">No participants enrolled yet.</p>
          )}
        </div>

        <div>
          <div className="text-xs font-medium text-zinc-500 mb-1">Console</div>
          <ConsoleUrlActions
            engagementId={engagement.engagement_id}
            engagementCode={engagement.engagement_code}
            engagementName={engagement.engagement_name ?? engagement.engagement_code ?? undefined}
          />
        </div>
      </div>

      <details className="bg-white border border-zinc-200 rounded-xl group">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-zinc-900 flex items-center justify-between">
          View full configuration
          <ChevronRight className="w-4 h-4 text-zinc-400 group-open:rotate-90 transition-transform" />
        </summary>
        <div className="px-4 pb-4 border-t border-zinc-100">
          <EngagementDetailsTab
            engagement={engagement}
            orgName={orgName}
            assessmentPackages={assessmentPackages}
            diagnosticPackages={diagnosticPackages}
            notificationServiceLabel={notificationServiceLabel}
            onManageChecklists={onManageChecklists}
          />
        </div>
      </details>
    </div>
  );
}

type DetailsProps = SharedProps & {
  onManageChecklists?: () => void;
};

export function EngagementDetailsTab({
  engagement,
  orgName,
  assessmentPackages,
  diagnosticPackages,
  onManageChecklists,
}: DetailsProps) {
  const b2b = isB2BEngagement(engagement.organization_id);
  const rd = (engagement as Engagement & { readiness?: ChecklistReadiness | null }).readiness;
  const labPartner = providerFromPackageId(
    engagement.diagnostic_package_id ??
      engagement.diagnostic_package_id_female ??
      engagement.diagnostic_package_id_male,
    new Map(diagnosticPackages.map((p) => [p.diagnostic_package_id, p])),
  );
  const isCamp = engagement.blood_collection_type === "camp_collection";

  const assessmentName =
    assessmentPackages.find((p) => p.package_id === engagement.assessment_package_id)
      ?.display_name ??
    assessmentPackages.find((p) => p.package_id === engagement.assessment_package_id)
      ?.package_code ??
    (engagement.assessment_package_id != null ? String(engagement.assessment_package_id) : "—");

  const diagnosticName =
    diagnosticPackages.find(
      (p) => p.diagnostic_package_id === engagement.diagnostic_package_id
    )?.package_name ??
    (engagement.diagnostic_package_id != null
      ? String(engagement.diagnostic_package_id)
      : "—");
  const packageName = (packageId: number | null | undefined) =>
    diagnosticPackages.find((p) => p.diagnostic_package_id === packageId)?.package_name ??
    (packageId != null ? String(packageId) : "—");
  const splitPackages =
    engagement.diagnostic_package_id_male != null && engagement.diagnostic_package_id_female != null;

  const hasCoords =
    engagement.latitude != null &&
    engagement.longitude != null &&
    !Number.isNaN(Number(engagement.latitude)) &&
    !Number.isNaN(Number(engagement.longitude));

  const mapsUrl = hasCoords
    ? `https://www.openstreetmap.org/?mlat=${engagement.latitude}&mlon=${engagement.longitude}#map=17/${engagement.latitude}/${engagement.longitude}`
    : null;

  const scheduleSummary = summarizeSlotDetail(engagement.slot_detail);

  const copyCoords = async () => {
    if (!hasCoords) return;
    try {
      await navigator.clipboard.writeText(`${engagement.latitude}, ${engagement.longitude}`);
    } catch {
      // ignore clipboard errors
    }
  };

  const readinessEmpty = !rd || rd.total === 0;
  const readinessBody = readinessEmpty ? (
    <p className="text-sm text-zinc-500">—</p>
  ) : (
    <>
      <div className="text-sm font-medium text-zinc-900">
        {rd.done}/{rd.total} ({rd.percent}%)
      </div>
      <div className="mt-1 h-2 w-full bg-zinc-100 rounded overflow-hidden">
        <div
          className="h-full bg-emerald-500 rounded transition-all"
          style={{ width: `${rd.percent}%` }}
        />
      </div>
      {rd.percent === 100 ? (
        <span className="inline-flex items-center gap-0.5 mt-1 text-[10px] font-medium bg-green-50 text-green-700 px-1.5 py-0.5 rounded">
          <Check className="w-3 h-3 shrink-0" />
          Ready
        </span>
      ) : null}
    </>
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-800">Readiness</h3>
        {onManageChecklists ? (
          <button
            type="button"
            onClick={onManageChecklists}
            className="w-full text-left rounded-lg hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            {readinessBody}
          </button>
        ) : (
          readinessBody
        )}
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-800">Location</h3>
        <div className="flex items-start gap-2">
          <MapPin className="w-4 h-4 text-zinc-400 mt-0.5 shrink-0" />
          <div className="space-y-1 min-w-0">
            <div className="font-medium text-zinc-900">
              {engagement.address || "No address set"}
            </div>
            <div className="text-zinc-600 text-sm">
              {[
                engagement.landmark,
                engagement.sub_locality,
                engagement.city,
                engagement.state,
                engagement.pincode,
                engagement.country,
              ]
                .filter(Boolean)
                .join(", ") || "—"}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <Field label="Landmark">{engagement.landmark ?? "—"}</Field>
          <Field label="Sub locality">{engagement.sub_locality ?? "—"}</Field>
          <Field label="City">{engagement.city ?? "—"}</Field>
          <Field label="Pincode">{engagement.pincode ?? "—"}</Field>
          <Field label="State">{engagement.state ?? "—"}</Field>
          <Field label="Country">{engagement.country ?? "—"}</Field>
          <Field label="Latitude">{engagement.latitude ?? "—"}</Field>
          <Field label="Longitude">{engagement.longitude ?? "—"}</Field>
        </div>
        {hasCoords ? (
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={mapsUrl!}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open in Maps
            </a>
            <button
              type="button"
              onClick={() => void copyCoords()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium"
            >
              Copy coordinates
            </button>
          </div>
        ) : null}
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-800">Schedule & packages</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {b2b ? <Field label="Organisation">{orgName}</Field> : null}
          <Field label="Metsights Engagement ID">
            {engagement.metsights_engagement_id ?? "—"}
          </Field>
          <Field label="Start">{String(engagement.start_date ?? "—")}</Field>
          <Field label="End">{String(engagement.end_date ?? "—")}</Field>
          <Field label="Blood collection">
            {formatBloodCollectionLabel(engagement.blood_collection_type)}
          </Field>
          {engagement.consultations &&
          Object.values(engagement.consultations).some(Boolean) ? (
            <Field label="Consultation mode">
              {formatConsultationModeLabel(engagement.consultation_mode)}
            </Field>
          ) : null}
          {labPartner !== "other" ? (
            <Field label="Lab partner">{diagnosticProviderDisplayName(labPartner)}</Field>
          ) : null}
          {isCamp && labPartner === "healthians" ? (
            <Field label="Healthians camp ID">
              {engagement.external_camp_id != null ? (
                String(engagement.external_camp_id)
              ) : (
                <span className="text-amber-700">Not added — needed before camp day</span>
              )}
            </Field>
          ) : null}
          {isCamp && labPartner === "healthians" && engagement.healthians_zone_id ? (
            <Field label="Healthians service area">{engagement.healthians_zone_id}</Field>
          ) : null}
          <Field label="Slot duration">
            {engagement.slot_duration != null ? `${engagement.slot_duration} min` : "—"}
          </Field>
          <Field label="Assessment package">{assessmentName}</Field>
          {splitPackages ? (
            <>
              <Field label="Male diagnostic package">
                <EntityLink to={entityPath.diagnosticPackage(engagement.diagnostic_package_id_male ?? "")}>
                  {packageName(engagement.diagnostic_package_id_male)}
                </EntityLink>
              </Field>
              <Field label="Female diagnostic package">
                <EntityLink to={entityPath.diagnosticPackage(engagement.diagnostic_package_id_female ?? "")}>
                  {packageName(engagement.diagnostic_package_id_female)}
                </EntityLink>
              </Field>
            </>
          ) : (
            <Field label="Diagnostic package">
              <EntityLink
                to={
                  engagement.diagnostic_package_id != null
                    ? entityPath.diagnosticPackage(engagement.diagnostic_package_id)
                    : null
                }
              >
                {diagnosticName}
              </EntityLink>
            </Field>
          )}
          <Field label="Create profile on Metsights">
            {engagement.create_profile_on_metsights ? "Yes" : "No"}
          </Field>
          <Field label="Enroll for FitPrint Full">
            {engagement.enroll_for_fitprint_full ? "Yes" : "No"}
          </Field>
          <Field label="Load previous assessment questionnaires">
            {engagement.load_prev_assessment_questionnaires ? "Yes" : "No"}
          </Field>
          {engagement.load_prev_assessment_questionnaires &&
            (engagement.load_prev_questionnaire_category_keys?.length ?? 0) > 0 && (
              <Field label="Load-prev categories">
                {(engagement.load_prev_questionnaire_category_keys ?? []).join(", ")}
              </Field>
            )}
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-800">On-site schedule</h3>
        {scheduleSummary.bloodCabins + scheduleSummary.consultCabins === 0 ? (
          <p className="text-sm text-zinc-500">
            {engagement.blood_collection_type === "home_collection"
              ? `Home collection — each participant picks their own slot with ${diagnosticProviderDisplayName(labPartner)}.`
              : "No on-site dates or cabins configured."}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {scheduleSummary.bloodDates > 0 && (
              <>
                <Field label="Blood test dates">{scheduleSummary.bloodDates}</Field>
                <Field label="Blood test cabins">{scheduleSummary.bloodCabins}</Field>
              </>
            )}
            {scheduleSummary.consultDates > 0 && (
              <>
                <Field label="Consultation dates">{scheduleSummary.consultDates}</Field>
                <Field label="Consultation cabins">{scheduleSummary.consultCabins}</Field>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function EngagementNotificationsTab({
  engagement,
  notificationServices,
  diagnosticPackages = [],
}: Pick<SharedProps, "engagement"> & {
  notificationServices?: NotificationServiceItem[];
  diagnosticPackages?: DiagnosticPackageBootstrapOption[];
}) {
  const [engagementTypes, setEngagementTypes] = useState<EngagementTypeItem[]>([]);
  const { canEdit } = usePermissions();
  const mayEdit = canEdit("notifications");
  const labPartner = providerFromPackageId(
    engagement.diagnostic_package_id ??
      engagement.diagnostic_package_id_female ??
      engagement.diagnostic_package_id_male,
    new Map(diagnosticPackages.map((p) => [p.diagnostic_package_id, p])),
  );

  useEffect(() => {
    engagementTypesApi
      .list()
      .then((res) => setEngagementTypes(res.data.data ?? []))
      .catch(() => setEngagementTypes([]));
  }, []);

  const engagementKind = useMemo(() => {
    const val = engagement.engagement_type;
    if (typeof val === "string" && !/^\d+$/.test(val)) return val;
    const match = engagementTypes.find(
      (t) => t.id === val || t.code === val
    );
    return match?.code ?? null;
  }, [engagement.engagement_type, engagementTypes]);

  const profileParams = useMemo(() => {
    if (!engagementKind) return null;
    return {
      engagement_kind: engagementKind,
      payment_type: engagement.payment_type ?? "paid_by_group",
      blood_collection_type: engagement.blood_collection_type ?? null,
      consultation_mode: engagement.consultation_mode ?? null,
      auto_booking: engagement.auto_booking ?? null,
    };
  }, [engagementKind, engagement]);

  const returnTo = useMemo(() => {
    const code = engagement.engagement_code?.trim();
    return code ? `/engagements/${encodeURIComponent(code)}?tab=notifications` : "/engagements";
  }, [engagement.engagement_code]);

  return (
    <div className="bg-white border border-zinc-200 rounded-xl p-4">
      <EngagementNotificationSetupPanel
        engagementId={engagement.engagement_id}
        profileParams={profileParams}
        returnTo={returnTo}
        notificationServices={notificationServices}
        diagnosticProvider={labPartner === "other" ? undefined : labPartner}
        needsBlood={getTypeConfig(engagementKind).needsBloodCollection}
        needsConsultation={getTypeConfig(engagementKind).needsConsultation}
        readOnly
      />
      {mayEdit && engagement.engagement_code ? (
        <div className="mt-4 flex justify-end border-t border-zinc-100 pt-4">
          <Link
            to={`/engagements/${encodeURIComponent(engagement.engagement_code)}/edit?step=notifications`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800"
            data-testid="engagement-notifications-change"
          >
            Change messages
          </Link>
        </div>
      ) : null}
    </div>
  );
}
