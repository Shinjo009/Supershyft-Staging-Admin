import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Bell,
  Loader2,
  Monitor,
  Pencil,
  ScrollText,
} from "lucide-react";
import {
  HeaderActionButton,
  PageHeaderActions,
  usePageHeader,
} from "../../layouts/PageHeaderActions";
import { PermissionGate } from "../../contexts/PermissionContext";
import { usePermissions } from "../../contexts/PermissionContext";
import { EngagementNotificationModal } from "./EngagementNotificationModal";
import { EngagementOnboardingAssistantsPanel } from "./EngagementOnboardingAssistantsPanel";
import { EngagementFeedbackPanel } from "./EngagementFeedbackPanel";
import { EngagementOperationsPanel } from "./EngagementOperationsPanel";
import { EngagementParticipantsPanel } from "./EngagementParticipantsPanel";
import {
  EngagementNotificationsTab,
  EngagementOverviewTab,
} from "./EngagementViewTabs";
import { buildIntegrationLogsPath } from "../integration-logs/integrationSyncLogsUtils";
import { formatEngagementStatusLabel } from "./engagementViewShared";
import { CampJourneyTab } from "./CampJourneyTab";
import { EngagementSetupChecklist } from "./EngagementSetupChecklist";
import { EngagementChecklistModal } from "./Engagements";
import {
  normalizeDiagnosticProvider,
  providerFromPackageId,
} from "./engagementProviderRules";
import { Tooltip } from "../../shared/ui/feedback";
import { isCampJourneyEngagement } from "./campJourneyUtils";
import {
  engagementChecklistsApi,
  engagementTypesApi,
  engagementsApi,
  getApiError,
  type AssessmentPackage,
  type ChecklistReadiness,
  type DiagnosticPackageBootstrapOption,
  type Engagement,
  type EngagementTypeItem,
  type NotificationServiceItem,
  type OrganizationListItem,
} from "../../lib/api";

const DETAIL_TABS = [
  { key: "overview", label: "Overview", hint: "Key details, progress and what is left to set up." },
  { key: "camp_journey", label: "Camp Journey", hint: "How far participants have got, step by step, on camp days." },
  { key: "participants", label: "Participants", hint: "Everyone in this engagement: bookings, reports and questionnaires." },
  { key: "feedback", label: "Feedback", hint: "Ratings and comments participants gave after the camp." },
  { key: "notifications", label: "Messages", hint: "Automatic WhatsApp and email messages for this engagement." },
  { key: "operations", label: "Data & reports", hint: "Add participants by CSV, assessments, and bulk report tools." },
  { key: "assistants", label: "Camp Crew", hint: "Phlebotomists, experts and staff working at this camp." },
] as const;

type DetailTab = (typeof DETAIL_TABS)[number]["key"];

function readinessFromChecklists(
  checklists: { readiness: { done: number; total: number; percent: number } }[],
): ChecklistReadiness | null {
  if (checklists.length === 0) return null;
  const done = checklists.reduce((sum, cl) => sum + (cl.readiness?.done ?? 0), 0);
  const total = checklists.reduce((sum, cl) => sum + (cl.readiness?.total ?? 0), 0);
  if (total === 0) return { done: 0, total: 0, percent: 0 };
  return { done, total, percent: Math.round((done / total) * 100) };
}

export function EngagementDetailPage() {
  const { engagementCode } = useParams<{ engagementCode: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canEditTask } = usePermissions();
  const mayEditChecklists = canEditTask("checklists_tasks", "assignments");
  const mayEditAssistants = canEditTask("engagements", "participants");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [engagement, setEngagement] = useState<Engagement | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationListItem[]>([]);
  const [engagementTypes, setEngagementTypes] = useState<EngagementTypeItem[]>([]);
  const [assessmentPackages, setAssessmentPackages] = useState<AssessmentPackage[]>([]);
  const [diagnosticPackages, setDiagnosticPackages] = useState<DiagnosticPackageBootstrapOption[]>([]);
  const [notificationServices, setNotificationServices] = useState<NotificationServiceItem[]>([]);

  const [notifyOpen, setNotifyOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);

  const activeTab = (searchParams.get("tab") as DetailTab | "progress" | null) ?? null;

  // Camp Journey exists only for B2B camps (organization set, camp collection).
  const showCampJourney = engagement ? isCampJourneyEngagement(engagement) : false;
  const visibleTabs = useMemo(
    () => DETAIL_TABS.filter((t) => t.key !== "camp_journey" || showCampJourney),
    [showCampJourney],
  );

  const resolvedTab: DetailTab = useMemo(() => {
    if (activeTab === "progress") return "overview";
    if (activeTab && visibleTabs.some((t) => t.key === activeTab)) {
      return activeTab;
    }
    return "overview";
  }, [activeTab, visibleTabs]);

  useEffect(() => {
    if (searchParams.get("tab") === "progress") {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("tab");
        return next;
      });
    }
  }, [searchParams, setSearchParams]);

  const setTab = (tab: DetailTab) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === "overview") {
        next.delete("tab");
      } else {
        next.set("tab", tab);
      }
      return next;
    });
  };

  const getOrgName = useCallback(
    (organizationId?: number | null) => {
      if (!organizationId) return "—";
      return organizations.find((o) => o.organization_id === organizationId)?.name ?? "—";
    },
    [organizations],
  );

  const getTypeDisplayName = useCallback(
    (type: string | number | null | undefined) => {
      if (type == null || type === "") return undefined;
      if (typeof type === "string" && !/^\d+$/.test(type)) return type;
      const id = typeof type === "number" ? type : Number(type);
      const row = engagementTypes.find((t) => t.id === id);
      return row?.display_name ?? row?.code;
    },
    [engagementTypes],
  );

  const notificationServiceLabel = useCallback(
    (serviceKey: string | null | undefined) => {
      if (!serviceKey) return "—";
      const svc = notificationServices.find((s) => s.service_key === serviceKey);
      return svc?.display_name ?? serviceKey;
    },
    [notificationServices],
  );

  const loadEngagement = useCallback(async () => {
    const code = (engagementCode ?? "").trim();
    if (!code) return;
    setLoading(true);
    setError(null);
    // Reference lists (org names, packages, message templates) are not needed to show the page:
    // load them alongside, from a short cache, and let them fill in.
    void engagementsApi
      .formBootstrapCached()
      .then((bootstrapRes) => {
        const bootstrap = bootstrapRes.data.data;
        setAssessmentPackages(bootstrap.assessment_packages ?? []);
        setDiagnosticPackages(bootstrap.diagnostic_packages ?? []);
        setNotificationServices(bootstrap.notification_services ?? []);
        setOrganizations(bootstrap.organizations ?? []);
      })
      .catch(() => undefined);
    void engagementTypesApi
      .list()
      .then((typesRes) => setEngagementTypes(typesRes.data.data ?? []))
      .catch(() => undefined);
    try {
      const engRes = await engagementsApi.getByCode(code);
      const detail = engRes.data.data;
      setEngagement({ ...detail, readiness: null } as Engagement & { readiness?: ChecklistReadiness | null });
      void engagementChecklistsApi
        .list(detail.engagement_id)
        .then((clRes) => {
          const readiness = readinessFromChecklists(clRes.data.data);
          setEngagement((prev) =>
            prev && prev.engagement_id === detail.engagement_id
              ? ({ ...prev, readiness } as Engagement & { readiness?: ChecklistReadiness | null })
              : prev,
          );
        })
        .catch(() => undefined);
    } catch (err) {
      setError(getApiError(err));
      setEngagement(null);
    } finally {
      setLoading(false);
    }
  }, [engagementCode]);

  useEffect(() => {
    void loadEngagement();
  }, [loadEngagement]);

  const typeLabel = getTypeDisplayName(engagement?.engagement_type);

  const headerConfig = useMemo(() => {
    if (!engagement) return null;
    const subtitle = [
      formatEngagementStatusLabel(engagement.status),
      engagement.engagement_code,
      typeLabel,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      title: engagement.engagement_name || engagement.engagement_code || engagementCode || "Engagement",
      subtitle,
      backTo: "/engagements",
    };
  }, [engagement, engagementCode, typeLabel]);

  usePageHeader(headerConfig);

  const engagementProvider = useMemo(() => {
    if (!engagement) return "other" as const;
    const byId = new Map(diagnosticPackages.map((p) => [p.diagnostic_package_id, p]));
    const id =
      engagement.diagnostic_package_id ??
      engagement.diagnostic_package_id_female ??
      engagement.diagnostic_package_id_male;
    return providerFromPackageId(id, byId);
  }, [engagement, diagnosticPackages]);

  const syncLogsTo = engagement
    ? buildIntegrationLogsPath({
        provider: engagementProvider === "other" ? "" : normalizeDiagnosticProvider(engagementProvider),
        engagement: String(engagement.engagement_id),
        time: "all",
      })
    : undefined;

  const openEdit = () => {
    const code = (engagement?.engagement_code ?? engagementCode ?? "").trim();
    if (!code) return;
    navigate(`/engagements/${encodeURIComponent(code)}/edit`);
  };

  if (!engagementCode) {
    return (
      <div className="p-6 text-sm text-zinc-600">
        Missing engagement code.{" "}
        <Link to="/engagements" className="underline">Back to list</Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)]">
      {engagement ? (
        <PageHeaderActions>
          <PermissionGate category="engagements" taskKey="records" action="edit">
            <HeaderActionButton label="Edit" icon={Pencil} onClick={openEdit} variant="secondary" />
          </PermissionGate>
          <PermissionGate category="notifications" action="edit">
            <HeaderActionButton
              label="Notify"
              icon={Bell}
              onClick={() => setNotifyOpen(true)}
              variant="secondary"
            />
          </PermissionGate>
          <HeaderActionButton
            label="Open console"
            icon={Monitor}
            onClick={() =>
              window.open(
                `/engagements/${engagement.engagement_id}/console`,
                "_blank",
                "noopener,noreferrer",
              )
            }
            variant="secondary"
          />
          {syncLogsTo ? (
            <PermissionGate category="system_monitoring">
              <HeaderActionButton
                label="Lab sync logs"
                icon={ScrollText}
                iconOnly
                onClick={() => navigate(syncLogsTo)}
                variant="secondary"
              />
            </PermissionGate>
          ) : null}
        </PageHeaderActions>
      ) : null}

      <div className="flex-1 overflow-y-auto min-w-0">
        <div className="flex gap-1 mb-5 border-b border-zinc-200 overflow-x-auto [&::-webkit-scrollbar]:hidden">
          {visibleTabs.map((tab) => (
            <Tooltip key={tab.key} content={tab.hint} placement="bottom" delay={500}>
            <button
              key={tab.key}
              type="button"
              onClick={() => setTab(tab.key)}
              aria-current={resolvedTab === tab.key ? "page" : undefined}
              data-testid={`engagement-tab-${tab.key}`}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
                resolvedTab === tab.key
                  ? "border-zinc-900 text-zinc-900"
                  : "border-transparent text-zinc-500 hover:text-zinc-700"
              }`}
            >
              {tab.label}
            </button>
            </Tooltip>
          ))}
        </div>
        <p className="-mt-3 mb-4 text-xs text-zinc-500">
          {visibleTabs.find((t) => t.key === resolvedTab)?.hint}
        </p>
        {error ? (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
          </div>
        ) : engagement ? (
          <>
            {resolvedTab === "overview" ? (
              <div className="space-y-4">
                <EngagementSetupChecklist
                  engagement={engagement}
                  engagementTypes={engagementTypes}
                  diagnosticPackages={diagnosticPackages}
                  onOpenTab={setTab}
                  onManageChecklists={mayEditChecklists ? () => setChecklistOpen(true) : undefined}
                  onEngagementChanged={() => void loadEngagement()}
                />
                <EngagementOverviewTab
                  engagement={engagement}
                  orgName={getOrgName(engagement.organization_id)}
                  assessmentPackages={assessmentPackages}
                  diagnosticPackages={diagnosticPackages}
                  notificationServiceLabel={notificationServiceLabel}
                  typeLabel={typeLabel}
                  onManageChecklists={mayEditChecklists ? () => setChecklistOpen(true) : undefined}
                />
              </div>
            ) : null}

            {resolvedTab === "camp_journey" ? (
              <CampJourneyTab engagementId={engagement.engagement_id} />
            ) : null}

            {resolvedTab === "participants" ? (
              <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
                <EngagementParticipantsPanel
                  engagementId={engagement.engagement_id}
                  engagementName={engagement.engagement_name ?? engagement.engagement_code ?? undefined}
                />
              </div>
            ) : null}

            {resolvedTab === "feedback" ? (
              <EngagementFeedbackPanel engagementId={engagement.engagement_id} />
            ) : null}

            {resolvedTab === "notifications" ? (
              <EngagementNotificationsTab
                engagement={engagement}
                notificationServices={notificationServices}
                diagnosticPackages={diagnosticPackages}
              />
            ) : null}

            {resolvedTab === "operations" ? (
              <div className="bg-white border border-zinc-200 rounded-xl p-4 max-w-3xl">
                <EngagementOperationsPanel
                  engagement={engagement}
                  active={true}
                  onEngagementUpdated={() => void loadEngagement()}
                />
              </div>
            ) : null}

            {resolvedTab === "assistants" ? (
              <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
                <EngagementOnboardingAssistantsPanel
                  engagementId={engagement.engagement_id}
                  engagementStatus={engagement.status}
                  engagementCode={engagement.engagement_code}
                  engagementName={engagement.engagement_name ?? engagement.engagement_code ?? undefined}
                  canEdit={mayEditAssistants}
                />
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {engagement ? (
        <>
          <EngagementNotificationModal
            open={notifyOpen}
            onClose={() => setNotifyOpen(false)}
            engagement={engagement}
          />
          <EngagementChecklistModal
            open={checklistOpen}
            onClose={() => {
              setChecklistOpen(false);
              void loadEngagement();
            }}
            engagement={engagement}
            onChanged={() => undefined}
          />
        </>
      ) : null}
    </div>
  );
}
