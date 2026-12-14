import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleDot,
  Clock,
  Copy,
  Download,
  Loader2,
  Minus,
  Save,
  Send,
  X,
} from "lucide-react";
import { Modal } from "../../shared/ui/Modal";
import {
  assessmentPackagesApi,
  assessmentsApi,
  getApiError,
  participantJourneyApi,
  usersApi,
  type ParticipantJourneyCategoryProgress,
  type ParticipantJourneyDetail,
  type ParticipantJourneyInstanceSummary,
  type UserDetail,
  type UserJourneyEngagement,
  type UserJourneyLine,
  type UserJourneyNotificationItem,
  type UserJourneyResponse,
  type UserJourneyStatus,
  type UserJourneyStep,
  type UserJourneyStepState,
} from "../../lib/api";
import { usePermissions } from "../../contexts/PermissionContext";
import { CopyQuestionnairesModal } from "./CopyQuestionnairesModal";
import { PushToMetsightsModal } from "./PushToMetsightsModal";
import {
  JOURNEY_METSIGHTS_CATEGORY_COLUMNS as METSIGHTS_CATEGORY_COLUMNS,
  formatJourneyStatusLabel,
  getCategoryProgress,
  instanceHasIncompleteAssignedCategories,
  isCategoryAssigned,
  sourceCopyCandidates,
} from "./participantJourneyUtils";
import { pushCategoriesForTypeCode } from "../engagements/engagementOperationsUtils";
import {
  JOURNEY_STATUS_LABEL,
  STEP_STATE_LABEL,
  defaultOpenEngagementId,
  defaultSelectedStep,
  engagementSubtitleParts,
  formatJourneyTime,
  lineRightText,
} from "./userJourneyUtils";
import { StepTracker } from "../journey/JourneyStepTracker";

const JOURNEY_STATUS_DOT: Record<UserJourneyStatus, string> = {
  completed: "bg-green-500",
  needs_attention: "bg-red-500",
  in_progress: "bg-amber-500",
  not_started: "bg-zinc-300",
};

const STEP_STATE_TEXT: Record<UserJourneyStepState, string> = {
  completed: "text-green-600",
  in_progress: "text-amber-600",
  pending: "text-zinc-400",
  failed: "text-red-600",
};

function LineIcon({ line }: { line: UserJourneyLine }) {
  if (line.state === "done") return <Check className="h-4 w-4 shrink-0 text-green-600" aria-label="done" />;
  if (line.state === "failed") return <X className="h-4 w-4 shrink-0 text-red-600" aria-label="failed" />;
  return (
    <span className="flex h-4 w-4 shrink-0 items-center justify-center" aria-label="not yet">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
    </span>
  );
}

const CHANNEL_LABEL: Record<string, string> = { whatsapp: "WhatsApp", email: "Email", sms: "SMS" };

function NotificationLog({ items }: { items: UserJourneyNotificationItem[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-zinc-100" data-testid="journey-notification-log">
      <table className="w-full min-w-[520px] text-xs">
        <thead className="bg-zinc-50 text-left text-zinc-500">
          <tr>
            <th className="px-3 py-2 font-medium">Service</th>
            <th className="w-28 px-3 py-2 font-medium">Channel</th>
            <th className="w-32 px-3 py-2 font-medium">Completed at</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {items.map((item) => {
            const status = (item.status ?? "").toLowerCase();
            return (
              <tr key={item.notification_id} data-testid={`journey-notification-${item.notification_id}`}>
                <td
                  className="break-words px-3 py-2 align-top text-zinc-700"
                  title={item.service_key ?? undefined}
                  data-testid="journey-notification-service"
                >
                  {item.service ?? <span className="text-zinc-400">--</span>}
                </td>
                <td className="px-3 py-2 align-top text-zinc-700" data-testid="journey-notification-channel">
                  <span>{item.channel ? CHANNEL_LABEL[item.channel] ?? item.channel : "--"}</span>
                  {status === "failed" || status === "pending" ? (
                    <span
                      className={
                        "ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium " +
                        (status === "failed" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700")
                      }
                      data-testid="journey-notification-status"
                    >
                      {status === "failed" ? "Failed" : "Pending"}
                    </span>
                  ) : null}
                </td>
                <td
                  className="px-3 py-2 align-top tabular-nums text-zinc-500"
                  data-testid="journey-notification-completed-at"
                >
                  {item.completed_at ? formatJourneyTime(item.completed_at) : "--"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function StepDetailCard({ step }: { step: UserJourneyStep }) {
  return (
    <div className="mt-4 rounded-lg border border-zinc-200 bg-white" data-testid="journey-step-card">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-2.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-sm font-medium text-zinc-900" data-testid="journey-step-card-name">
            {step.name}
          </span>
          <span className={`text-xs ${STEP_STATE_TEXT[step.state]}`} data-testid="journey-step-card-state">
            {STEP_STATE_LABEL[step.state]}
          </span>
        </div>
        <span className="shrink-0 text-xs text-zinc-500" data-testid="journey-step-card-tally">
          {step.done} of {step.total} steps
        </span>
      </div>
      <ul className="divide-y divide-zinc-50">
        {step.lines.map((line) => (
          <li
            key={line.key}
            className="px-4 py-2.5 text-sm"
            data-testid={`journey-line-${line.key}`}
            data-state={line.state}
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5">
                <LineIcon line={line} />
              </span>
              <span className="min-w-0 flex-1 break-words text-zinc-700">
                {line.text}
                {line.state === "failed" && line.reason ? (
                  <span className="ml-2 text-zinc-400">{line.reason}</span>
                ) : null}
              </span>
              <span
                className="shrink-0 text-xs tabular-nums text-zinc-500"
                data-testid={`journey-line-right-${line.key}`}
              >
                {lineRightText(line)}
              </span>
            </div>
            {line.items && line.items.length > 0 ? (
              <div className="mt-2 pl-7">
                <NotificationLog items={line.items} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function formatAnswer(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function unansweredLabel(q: {
  question_text?: string | null;
  question_key?: string | null;
  question_id: number;
  is_required?: boolean;
}) {
  const name = (q.question_text || q.question_key || `Question #${q.question_id}`).trim();
  return q.is_required ? `${name} (required)` : name;
}

function CategoryStatusIcon({
  progress,
  assigned,
}: {
  progress?: ParticipantJourneyCategoryProgress;
  assigned: boolean;
}) {
  if (!assigned) {
    return <Clock className="w-4 h-4 text-zinc-400" />;
  }
  if (!progress || (progress.status !== "complete" && !progress.has_responses)) {
    return <Minus className="w-4 h-4 text-zinc-400" />;
  }
  if (progress.status !== "complete" && progress.has_responses) {
    return <PartialStatusIcon unanswered={progress.unanswered ?? []} />;
  }
  if (progress.status === "complete" && progress.is_submitted) {
    return <CheckCheck className="w-4 h-4 text-emerald-600" />;
  }
  return <CheckCheck className="w-4 h-4 text-zinc-900" />;
}

function PartialStatusIcon({
  unanswered,
}: {
  unanswered: NonNullable<ParticipantJourneyCategoryProgress["unanswered"]>;
}) {
  const [tip, setTip] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const heading = unanswered.length > 0 ? `Unanswered (${unanswered.length})` : "Partially filled";

  return (
    <span
      className="inline-flex"
      onMouseEnter={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const below = rect.top < 220;
        setTip({
          left: rect.left + rect.width / 2,
          top: below ? rect.bottom : rect.top,
          below,
        });
      }}
      onMouseLeave={() => setTip(null)}
    >
      <CircleDot className="w-4 h-4 text-amber-500" />
      {tip ? (
        <span
          role="tooltip"
          className="fixed z-50 w-72 max-h-64 overflow-y-auto rounded-md bg-zinc-900 px-2.5 py-1.5 text-left text-[11px] leading-snug text-white shadow-lg"
          style={{
            left: tip.left,
            top: tip.top,
            transform: tip.below ? "translate(-50%, 4px)" : "translate(-50%, -100%)",
          }}
        >
          <span className="block font-medium mb-1">{heading}</span>
          {unanswered.length > 0 ? (
            <ul className="space-y-0.5">
              {unanswered.map((q) => (
                <li key={q.question_id}>• {unansweredLabel(q)}</li>
              ))}
            </ul>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

function CategoryLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
      <span className="font-medium text-zinc-600">Legend:</span>
      <span className="inline-flex items-center gap-1">
        <CheckCheck className="w-3.5 h-3.5 text-zinc-900" /> Filled
      </span>
      <span className="inline-flex items-center gap-1">
        <CheckCheck className="w-3.5 h-3.5 text-emerald-600" /> Submitted
      </span>
      <span className="inline-flex items-center gap-1">
        <CircleDot className="w-3.5 h-3.5 text-amber-500" /> Partial
      </span>
      <span className="inline-flex items-center gap-1">
        <Minus className="w-3.5 h-3.5 text-zinc-400" /> Not started
      </span>
      <span className="inline-flex items-center gap-1">
        <Clock className="w-3.5 h-3.5 text-zinc-400" /> Not assigned
      </span>
    </div>
  );
}

function AnswerStateBadge({ state }: { state: string }) {
  if (state === "submitted") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-100">
        Submitted
      </span>
    );
  }
  if (state === "draft") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-900 border border-amber-100">
        Draft
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 text-zinc-600 border border-zinc-200">
      Empty
    </span>
  );
}

type AssessmentActions = {
  renderCopyButton: (row: ParticipantJourneyInstanceSummary, className?: string) => ReactNode;
  renderPushButton: (row: ParticipantJourneyInstanceSummary, className?: string) => ReactNode;
  renderImportButton: (row: ParticipantJourneyInstanceSummary, className?: string) => ReactNode;
  renderStatusToggle: (row: ParticipantJourneyInstanceSummary) => ReactNode;
  openDetail: (instanceId: number) => void;
};

function EngagementAssessmentDetail({
  engagementId,
  instances,
  actions,
}: {
  engagementId: number;
  instances: ParticipantJourneyInstanceSummary[];
  actions: AssessmentActions;
}) {
  const formatStatusLabel = formatJourneyStatusLabel;

  return (
    <div className="mt-6 border-t border-zinc-100 pt-4" data-testid={`assessment-detail-${engagementId}`}>
      <h3 className="text-sm font-semibold text-zinc-900">Assessment detail</h3>
      <p className="mt-0.5 text-xs text-zinc-500">
        {instances.length} assessment{instances.length === 1 ? "" : "s"} for this engagement
      </p>

      <div className="mt-3 flex flex-col gap-3 md:hidden">
        {instances.length === 0 ? (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-center text-sm text-zinc-500">
            No assessments found for this engagement.
          </div>
        ) : (
          instances.map((row) => (
            <div
              key={row.assessment_instance_id}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-4 transition-shadow hover:border-zinc-300 hover:shadow-sm"
            >
              <button
                type="button"
                onClick={() => void actions.openDetail(row.assessment_instance_id)}
                className="w-full text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-900">
                      {row.package_display_name || row.package_code || `Package #${row.package_id}`}
                    </p>
                    <p className="mt-1 truncate text-xs text-zinc-500">#{row.assessment_instance_id}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium capitalize text-zinc-600">
                    {actions.renderStatusToggle(row)}
                    {formatStatusLabel(row.status)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-xs">
                  {METSIGHTS_CATEGORY_COLUMNS.map((col) => {
                    const assigned = isCategoryAssigned(
                      row.category_progress,
                      col.key,
                      row.assessment_type_code,
                    );
                    const progress = getCategoryProgress(row.category_progress, col.key);
                    return (
                      <span
                        key={col.key}
                        className="inline-flex items-center gap-1 text-zinc-600"
                        title={col.label}
                      >
                        <CategoryStatusIcon progress={progress} assigned={assigned} />
                        <span className="max-w-[5rem] truncate">{col.label}</span>
                      </span>
                    );
                  })}
                </div>
              </button>
              <div className="mt-3 flex items-center justify-end gap-1 border-t border-zinc-200 pt-3">
                {actions.renderCopyButton(row)}
                {actions.renderPushButton(row)}
                {actions.renderImportButton(row)}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="mt-3 hidden md:block">
        <div className="mb-2">
          <CategoryLegend />
        </div>
        <div className="overflow-x-auto rounded-lg border border-zinc-200">
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 text-left text-zinc-500">
                <th className="px-4 py-3 font-medium">Package</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {METSIGHTS_CATEGORY_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    className="whitespace-nowrap px-3 py-3 text-center font-medium"
                  >
                    {col.label}
                  </th>
                ))}
                <th className="w-28 px-4 py-3 font-medium"> </th>
              </tr>
            </thead>
            <tbody>
              {instances.length === 0 ? (
                <tr>
                  <td
                    colSpan={3 + METSIGHTS_CATEGORY_COLUMNS.length}
                    className="px-4 py-8 text-center text-zinc-500"
                  >
                    No assessments found for this engagement.
                  </td>
                </tr>
              ) : (
                instances.map((row) => (
                  <tr
                    key={row.assessment_instance_id}
                    className="border-b border-zinc-100 last:border-0"
                  >
                    <td className="px-4 py-3 text-zinc-900">
                      <div className="font-medium">
                        {row.package_display_name || row.package_code || `Package #${row.package_id}`}
                      </div>
                      <div className="text-xs text-zinc-500">#{row.assessment_instance_id}</div>
                    </td>
                    <td className="px-4 py-3 text-zinc-700">
                      <div className="flex items-center gap-2 capitalize">
                        {actions.renderStatusToggle(row)}
                        <span>{formatStatusLabel(row.status)}</span>
                      </div>
                    </td>
                    {METSIGHTS_CATEGORY_COLUMNS.map((col) => {
                      const assigned = isCategoryAssigned(
                        row.category_progress,
                        col.key,
                        row.assessment_type_code,
                      );
                      const progress = getCategoryProgress(row.category_progress, col.key);
                      return (
                        <td key={col.key} className="px-3 py-3 text-center">
                          <div className="flex justify-center">
                            <CategoryStatusIcon progress={progress} assigned={assigned} />
                          </div>
                        </td>
                      );
                    })}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {actions.renderCopyButton(row)}
                        {actions.renderPushButton(row)}
                        {actions.renderImportButton(row)}
                        <button
                          type="button"
                          onClick={() => void actions.openDetail(row.assessment_instance_id)}
                          className="px-1.5 py-1 text-xs font-medium text-zinc-900 hover:underline"
                        >
                          View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function EngagementRow({
  engagement,
  open,
  onToggle,
  instances,
  actions,
}: {
  engagement: UserJourneyEngagement;
  open: boolean;
  onToggle: () => void;
  instances: ParticipantJourneyInstanceSummary[];
  actions: AssessmentActions;
}) {
  const journey = engagement.journey;
  const [selected, setSelected] = useState<number | null>(() =>
    journey ? defaultSelectedStep(journey.steps) : null,
  );
  const subtitle = engagementSubtitleParts(engagement);
  const status = journey?.status;

  return (
    <section
      className="rounded-xl border border-zinc-200 bg-white"
      data-testid={`journey-engagement-${engagement.engagement_id}`}
    >
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-900">{engagement.engagement_type_name}</h2>
            {engagement.engagement_status ? (
              <span
                className="rounded border border-zinc-300 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-600"
                data-testid="journey-engagement-status"
              >
                {engagement.engagement_status}
              </span>
            ) : null}
          </div>
          {subtitle.length > 0 ? (
            <p className="mt-1 break-words text-xs text-zinc-500" data-testid="journey-engagement-subtitle">
              {subtitle.join("  ·  ")}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {status ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-700" data-testid="journey-status">
              <span className={`h-2 w-2 rounded-full ${JOURNEY_STATUS_DOT[status]}`} />
              {JOURNEY_STATUS_LABEL[status]}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            aria-expanded={open}
            data-testid="journey-toggle"
          >
            {open ? "Hide journey" : "View journey"}
            {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-zinc-100 px-4 py-4">
          {journey ? (
            <>
              <StepTracker
                stateLabel={STEP_STATE_LABEL}
                steps={journey.steps}
                selected={selected}
                onSelect={(i) => setSelected((cur) => (cur === i ? null : i))}
              />
              {selected != null && journey.steps[selected] ? (
                <StepDetailCard step={journey.steps[selected]} />
              ) : null}
            </>
          ) : (
            <p className="text-sm text-zinc-500" data-testid="journey-unsupported">
              {engagement.unsupported_reason}
            </p>
          )}
          <EngagementAssessmentDetail
            engagementId={engagement.engagement_id}
            instances={instances}
            actions={actions}
          />
        </div>
      ) : null}
    </section>
  );
}

export function ParticipantJourneyPage() {
  const { canEdit, canEditTask } = usePermissions();
  const mayEditUsers = canEdit("users");
  const mayEditAssessments = canEdit("assessments");
  const mayEditEngagementIntegrations = canEditTask("engagements", "integrations");
  const { userId: userIdParam } = useParams<{ userId: string }>();
  const userId = Number(userIdParam);
  const navigate = useNavigate();

  const [data, setData] = useState<UserJourneyResponse | null>(null);
  const [userDetail, setUserDetail] = useState<UserDetail | null>(null);
  const [instances, setInstances] = useState<ParticipantJourneyInstanceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<Set<number>>(new Set());

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<ParticipantJourneyDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [openCategories, setOpenCategories] = useState<Record<number, boolean>>({});
  const [metsightsProfileInput, setMetsightsProfileInput] = useState("");
  const [metsightsProfileSaving, setMetsightsProfileSaving] = useState(false);
  const [metsightsProfileCreating, setMetsightsProfileCreating] = useState(false);
  const [metsightsProfileError, setMetsightsProfileError] = useState<string | null>(null);
  const [metsightsProfileSuccess, setMetsightsProfileSuccess] = useState<string | null>(null);
  const [importingInstanceId, setImportingInstanceId] = useState<number | null>(null);
  const [importFeedback, setImportFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null,
  );
  const [togglingStatusInstanceId, setTogglingStatusInstanceId] = useState<number | null>(null);
  const [copyModalDest, setCopyModalDest] = useState<ParticipantJourneyInstanceSummary | null>(null);
  const [pushModalRow, setPushModalRow] = useState<ParticipantJourneyInstanceSummary | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null,
  );

  // Rows opened by default only once per user, so a later (or duplicate) response never
  // collapses a row the admin opened.
  const defaultsAppliedFor = useRef<number | null>(null);

  const loadAssessments = useCallback(async () => {
    if (!Number.isFinite(userId) || userId <= 0) return;
    try {
      const bootstrap = await participantJourneyApi.pageBootstrap(userId, { page: 1, limit: 100 });
      const userData = bootstrap.data.data.user;
      setUserDetail(userData);
      setMetsightsProfileInput(userData.metsights_profile_id ?? "");
      setMetsightsProfileError(null);
      setMetsightsProfileSuccess(null);
      setInstances(bootstrap.data.data.journey.instances ?? []);
    } catch {
      // Journey still loads if assessment bootstrap fails.
      setInstances([]);
    }
  }, [userId]);

  const load = useCallback(
    async (isActive: () => boolean) => {
      if (!Number.isFinite(userId) || userId <= 0) {
        setError("Invalid user");
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const [journeyRes] = await Promise.all([
          participantJourneyApi.engagementJourneys(userId),
          loadAssessments(),
        ]);
        if (!isActive()) return;
        const payload = journeyRes.data.data;
        setData(payload);
        if (defaultsAppliedFor.current !== userId) {
          defaultsAppliedFor.current = userId;
          const first = defaultOpenEngagementId(payload.engagements);
          setOpenIds(first != null ? new Set([first]) : new Set());
        }
      } catch (err) {
        if (isActive()) setError(getApiError(err));
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [userId, loadAssessments],
  );

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const refreshDetailIfOpen = async (instanceId: number) => {
    if (!detailOpen || detail?.assessment_instance_id !== instanceId || !Number.isFinite(userId)) return;
    try {
      const res = await participantJourneyApi.detail(userId, instanceId);
      setDetail(res.data.data);
    } catch {
      // Keep existing detail if refresh fails after import.
    }
  };

  const handleImportAnswers = async (row: ParticipantJourneyInstanceSummary) => {
    const instanceId = row.assessment_instance_id;
    setImportingInstanceId(instanceId);
    setImportFeedback(null);
    try {
      const catsRes = await assessmentPackagesApi.listCategories(row.package_id);
      const metsightsCategories = (catsRes.data.data ?? []).filter(
        (cat) => cat.category_of === "metsights" && (cat.category_key ?? "").trim(),
      );

      if (metsightsCategories.length === 0) {
        setImportFeedback({
          type: "error",
          message: "No Metsights categories are assigned to this assessment package.",
        });
        return;
      }

      let totalImported = 0;
      let categoriesSkipped = 0;
      const importedByCategory: string[] = [];
      const errors: string[] = [];

      const batchRes = await assessmentsApi.importMetsightsCategoryAnswersBatch(instanceId, {
        categories: metsightsCategories.map((cat) => ({
          category: cat.category_key!.trim(),
          category_of: "metsights",
          reload: 1,
        })),
      });
      for (const resultRow of batchRes.data.data.results) {
        if (!resultRow.ok) {
          errors.push(`${resultRow.category}: ${resultRow.message ?? "Import failed"}`);
          continue;
        }
        const result = resultRow.result;
        if (result.status === "skipped") {
          categoriesSkipped += 1;
        } else {
          const n = result.responses_imported ?? 0;
          totalImported += n;
          if (n > 0) {
            importedByCategory.push(`${resultRow.category}: ${n}`);
          }
        }
      }

      if (errors.length === metsightsCategories.length) {
        setImportFeedback({
          type: "error",
          message: errors.join(" · "),
        });
        return;
      }

      const parts: string[] = [
        `Imported ${totalImported} answer${totalImported === 1 ? "" : "s"} from Metsights`,
      ];
      if (importedByCategory.length > 0) {
        parts.push(`(${importedByCategory.join(", ")})`);
      }
      if (categoriesSkipped > 0) {
        parts.push(
          `${categoriesSkipped} categor${categoriesSkipped === 1 ? "y" : "ies"} already had responses`,
        );
      }
      if (errors.length > 0) {
        parts.push(`partial errors: ${errors.join(" · ")}`);
      }

      setImportFeedback({
        type: errors.length > 0 ? "error" : "success",
        message: parts.join(" · "),
      });
      await loadAssessments();
      await refreshDetailIfOpen(instanceId);
    } catch (err) {
      setImportFeedback({ type: "error", message: getApiError(err) });
    } finally {
      setImportingInstanceId(null);
    }
  };

  const handleToggleStatus = async (row: ParticipantJourneyInstanceSummary) => {
    const instanceId = row.assessment_instance_id;
    const isCompleted = (row.status ?? "").toLowerCase() === "completed";
    const nextStatus = isCompleted ? "active" : "completed";

    setTogglingStatusInstanceId(instanceId);
    setImportFeedback(null);
    try {
      await assessmentsApi.updateStatus(instanceId, nextStatus);
      setImportFeedback({
        type: "success",
        message: `Assessment marked as ${nextStatus === "completed" ? "complete" : "active"}.`,
      });
      await loadAssessments();
      await refreshDetailIfOpen(instanceId);
    } catch (err) {
      setImportFeedback({ type: "error", message: getApiError(err) });
    } finally {
      setTogglingStatusInstanceId(null);
    }
  };

  const openDetail = async (instanceId: number) => {
    if (!Number.isFinite(userId)) return;
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);
    setOpenCategories({});
    try {
      const res = await participantJourneyApi.detail(userId, instanceId);
      setDetail(res.data.data);
    } catch (err) {
      setDetailError(getApiError(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleCategory = (id: number) => {
    setOpenCategories((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const saveMetsightsProfileId = async (value: string) => {
    if (!Number.isFinite(userId)) return;
    setMetsightsProfileSaving(true);
    setMetsightsProfileError(null);
    setMetsightsProfileSuccess(null);
    try {
      const res = await usersApi.updateMetsightsProfileId(userId, value);
      const saved = res.data.data.metsights_profile_id ?? "";
      setMetsightsProfileInput(saved);
      setUserDetail((prev) =>
        prev ? { ...prev, metsights_profile_id: res.data.data.metsights_profile_id } : prev,
      );
      setMetsightsProfileSuccess(saved ? "Metsights profile ID saved." : "Metsights profile ID cleared.");
    } catch (err) {
      setMetsightsProfileError(getApiError(err));
    } finally {
      setMetsightsProfileSaving(false);
    }
  };

  const handleSaveMetsightsProfileId = () => saveMetsightsProfileId(metsightsProfileInput.trim());
  const handleClearMetsightsProfileId = () => saveMetsightsProfileId("");

  const handleCreateMetsightsProfile = async () => {
    if (!Number.isFinite(userId)) return;
    setMetsightsProfileCreating(true);
    setMetsightsProfileError(null);
    setMetsightsProfileSuccess(null);
    try {
      const res = await usersApi.retryMetsightsProfile(userId);
      const saved = res.data.data.metsights_profile_id ?? "";
      setMetsightsProfileInput(saved);
      setUserDetail((prev) =>
        prev ? { ...prev, metsights_profile_id: res.data.data.metsights_profile_id } : prev,
      );
      setMetsightsProfileSuccess(
        saved ? "Metsights profile created." : "Metsights profile request completed.",
      );
    } catch (err) {
      setMetsightsProfileError(getApiError(err));
    } finally {
      setMetsightsProfileCreating(false);
    }
  };

  const metsightsProfileDirty =
    (metsightsProfileInput.trim() || "") !== ((userDetail?.metsights_profile_id ?? "").trim() || "");

  const renderCopyButton = (row: ParticipantJourneyInstanceSummary, className = "") => {
    if (!mayEditAssessments) return null;
    const candidates = sourceCopyCandidates(row, instances);
    const show =
      instanceHasIncompleteAssignedCategories(row) &&
      candidates.length > 0 &&
      (row.status || "").toLowerCase() === "active";
    if (!show) return null;

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setCopyModalDest(row);
          setActionFeedback(null);
        }}
        disabled={importingInstanceId !== null || togglingStatusInstanceId !== null}
        className={`rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50 ${className}`}
        title="Copy questionnaire answers from another assessment"
      >
        <Copy className="h-4 w-4" />
      </button>
    );
  };

  const renderPushButton = (row: ParticipantJourneyInstanceSummary, className = "") => {
    if (!mayEditEngagementIntegrations) return null;
    const hasRecord = Boolean((row.metsights_record_id ?? "").trim());
    const canPush = hasRecord && pushCategoriesForTypeCode(row.assessment_type_code).length > 0;
    if (!canPush) return null;

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPushModalRow(row);
          setActionFeedback(null);
        }}
        disabled={importingInstanceId !== null || togglingStatusInstanceId !== null}
        className={`rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 ${className}`}
        title="Push questionnaire answers to MetSights"
      >
        <Send className="h-4 w-4" />
      </button>
    );
  };

  const renderImportButton = (row: ParticipantJourneyInstanceSummary, className = "") => {
    if (!mayEditAssessments) return null;
    const hasRecord = Boolean((row.metsights_record_id ?? "").trim());
    const isImporting = importingInstanceId === row.assessment_instance_id;

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleImportAnswers(row);
        }}
        disabled={!hasRecord || importingInstanceId !== null}
        className={`rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-zinc-400 ${className}`}
        title={
          hasRecord
            ? "Import questionnaire answers from Metsights"
            : "No Metsights record linked to this assessment"
        }
      >
        {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
      </button>
    );
  };

  const renderStatusToggle = (row: ParticipantJourneyInstanceSummary) => {
    const isCompleted = (row.status ?? "").toLowerCase() === "completed";
    if (!mayEditAssessments) {
      return isCompleted ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
      ) : (
        <Circle className="h-4 w-4 text-zinc-400" />
      );
    }
    const isToggling = togglingStatusInstanceId === row.assessment_instance_id;
    const isBusy = togglingStatusInstanceId !== null || importingInstanceId !== null;

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleToggleStatus(row);
        }}
        disabled={isBusy}
        className="rounded-lg p-1 transition-colors hover:bg-zinc-100 disabled:opacity-50"
        title={isCompleted ? "Mark as active" : "Mark as complete"}
      >
        {isToggling ? (
          <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
        ) : isCompleted ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        ) : (
          <Circle className="h-4 w-4 text-zinc-400" />
        )}
      </button>
    );
  };

  const assessmentActions: AssessmentActions = {
    renderCopyButton,
    renderPushButton,
    renderImportButton,
    renderStatusToggle,
    openDetail,
  };

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate("/users");
  };

  const journeyUser = data?.user;
  const displayUser = userDetail ?? journeyUser;
  const fullName =
    [displayUser?.first_name, displayUser?.last_name].filter(Boolean).join(" ") || "User";

  return (
    <div className="mx-auto max-w-5xl px-3 py-4 sm:px-6 sm:py-6">
      <button
        type="button"
        onClick={goBack}
        className="mb-3 inline-flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900"
        data-testid="journey-back"
      >
        <ChevronLeft className="h-4 w-4" />
        User details
      </button>
      <h1 className="text-lg font-semibold text-zinc-900 sm:text-xl">User Journey</h1>
      {displayUser ? (
        <p className="mt-1 text-xs text-zinc-500" data-testid="journey-user-line">
          {[
            fullName,
            "phone" in displayUser ? displayUser.phone : null,
            String("user_id" in displayUser ? displayUser.user_id : userId),
          ]
            .filter(Boolean)
            .join("  ·  ")}
        </p>
      ) : null}

      {!loading && userDetail ? (
        <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-4">
            <div className="min-w-0 flex-1">
              <label htmlFor="metsights-profile-id" className="mb-1 block text-sm font-medium text-zinc-700">
                Metsights profile ID
              </label>
              <input
                id="metsights-profile-id"
                type="text"
                value={metsightsProfileInput}
                onChange={(e) => {
                  setMetsightsProfileInput(e.target.value);
                  setMetsightsProfileSuccess(null);
                  setMetsightsProfileError(null);
                }}
                placeholder="Paste Metsights profile UUID"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                autoComplete="off"
                spellCheck={false}
                disabled={!mayEditUsers}
              />
              <p className="mt-1.5 text-xs text-zinc-500">
                Links this user to Metsights for records, Bio AI reports, and imports. Leave empty and
                save to clear.
              </p>
            </div>
            {mayEditUsers ? (
              <div className="flex shrink-0 flex-wrap gap-2">
                {!(userDetail.metsights_profile_id ?? "").trim() ? (
                  <button
                    type="button"
                    onClick={() => void handleCreateMetsightsProfile()}
                    disabled={metsightsProfileCreating || metsightsProfileSaving}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    {metsightsProfileCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {metsightsProfileCreating ? "Creating…" : "Create MetSights profile"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void handleSaveMetsightsProfileId()}
                  disabled={metsightsProfileSaving || metsightsProfileCreating || !metsightsProfileDirty}
                  className="inline-flex min-w-[5.5rem] items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {metsightsProfileSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {metsightsProfileSaving ? "Saving…" : "Save"}
                </button>
                {(userDetail.metsights_profile_id ?? "").trim() ? (
                  <button
                    type="button"
                    onClick={() => void handleClearMetsightsProfileId()}
                    disabled={metsightsProfileSaving}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          {metsightsProfileError ? (
            <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{metsightsProfileError}</div>
          ) : null}
          {metsightsProfileSuccess ? (
            <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
              {metsightsProfileSuccess}
            </div>
          ) : null}
        </div>
      ) : null}

      {importFeedback ? (
        <div
          className={`mt-4 rounded-lg p-3 text-sm ${
            importFeedback.type === "success"
              ? "bg-emerald-50 text-emerald-800"
              : "bg-red-50 text-red-700"
          }`}
        >
          {importFeedback.message}
        </div>
      ) : null}
      {actionFeedback ? (
        <div
          className={`mt-4 rounded-lg p-3 text-sm ${
            actionFeedback.type === "success"
              ? "bg-emerald-50 text-emerald-800"
              : "bg-red-50 text-red-700"
          }`}
        >
          {actionFeedback.message}
        </div>
      ) : null}

      <div className="mt-5 space-y-3">
        {loading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-7 w-7 animate-spin text-zinc-400" />
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
        ) : data && data.engagements.length === 0 ? (
          <p
            className="rounded-xl border border-zinc-200 bg-white px-4 py-6 text-sm text-zinc-500"
            data-testid="journey-empty"
          >
            This user is not enrolled in any engagement.
          </p>
        ) : (
          data?.engagements.map((engagement) => (
            <EngagementRow
              key={engagement.engagement_id}
              engagement={engagement}
              open={openIds.has(engagement.engagement_id)}
              onToggle={() =>
                setOpenIds((cur) => {
                  const next = new Set(cur);
                  if (next.has(engagement.engagement_id)) next.delete(engagement.engagement_id);
                  else next.add(engagement.engagement_id);
                  return next;
                })
              }
              instances={instances.filter((i) => i.engagement_id === engagement.engagement_id)}
              actions={assessmentActions}
            />
          ))
        )}
      </div>

      <CopyQuestionnairesModal
        open={copyModalDest !== null}
        onClose={() => setCopyModalDest(null)}
        userId={userId}
        destination={copyModalDest}
        candidates={copyModalDest ? sourceCopyCandidates(copyModalDest, instances) : []}
        onSuccess={(message) => {
          setImportFeedback(null);
          setActionFeedback({ type: "success", message });
          void loadAssessments();
          if (copyModalDest) {
            void refreshDetailIfOpen(copyModalDest.assessment_instance_id);
          }
        }}
      />

      <PushToMetsightsModal
        open={pushModalRow !== null}
        onClose={() => setPushModalRow(null)}
        row={pushModalRow}
        onSuccess={(message) => {
          setImportFeedback(null);
          setActionFeedback({ type: "success", message });
        }}
      />

      <Modal
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetail(null);
          setDetailError(null);
        }}
        title="Assessment detail"
        maxWidthClassName="max-w-2xl w-[calc(100vw-1.5rem)] sm:w-full"
      >
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {detailLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-zinc-400" />
            </div>
          ) : null}
          {detailError ? (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{detailError}</div>
          ) : null}
          {detail && !detailLoading ? (
            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-zinc-100 bg-zinc-50 p-3 sm:grid-cols-2">
                <div>
                  <span className="text-xs uppercase tracking-wide text-zinc-500">Package</span>
                  <p className="mt-0.5 font-medium text-zinc-900">
                    {detail.package.package_display_name || detail.package.package_code || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-xs uppercase tracking-wide text-zinc-500">Engagement</span>
                  <p className="mt-0.5 font-medium text-zinc-900">
                    {detail.engagement.engagement_name || detail.engagement.engagement_code || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-xs uppercase tracking-wide text-zinc-500">Instance status</span>
                  <p className="mt-0.5 capitalize text-zinc-800">
                    {(detail.status || "—").replace(/_/g, " ")}
                  </p>
                </div>
                <div>
                  <span className="text-xs uppercase tracking-wide text-zinc-500">Progress</span>
                  <ul className="mt-1 space-y-1 text-xs text-zinc-700">
                    {detail.category_progress.length === 0 ? (
                      <li>—</li>
                    ) : (
                      detail.category_progress.map((c) => (
                        <li key={c.category_id}>
                          {c.display_name || c.category_key || c.category_id}:{" "}
                          <span className="font-medium">{c.status}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Questionnaire
                </h3>
                <div className="space-y-2">
                  {detail.categories.map((cat) => {
                    const expanded = openCategories[cat.category_id] ?? true;
                    return (
                      <div
                        key={cat.category_id}
                        className="overflow-hidden rounded-lg border border-zinc-200 bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => toggleCategory(cat.category_id)}
                          className="flex w-full items-center gap-2 bg-zinc-50 px-3 py-2.5 text-left text-sm font-medium text-zinc-900 hover:bg-zinc-100"
                        >
                          {expanded ? (
                            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
                          )}
                          <span className="truncate">
                            {cat.display_name || cat.category_key || `Category ${cat.category_id}`}
                          </span>
                          <span className="ml-auto text-xs font-normal text-zinc-500">
                            {cat.questions.length} questions
                          </span>
                        </button>
                        {expanded ? (
                          <ul className="divide-y divide-zinc-100">
                            {cat.questions.map((q) => (
                              <li key={q.question_id} className="space-y-1.5 px-3 py-3">
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                  <p className="break-words text-sm font-medium text-zinc-900">
                                    {q.question_text || q.question_key || `Question ${q.question_id}`}
                                  </p>
                                  <AnswerStateBadge state={q.answer_state} />
                                </div>
                                {q.help_text ? (
                                  <p className="break-words text-xs text-zinc-500">{q.help_text}</p>
                                ) : null}
                                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-zinc-100 bg-zinc-50 p-2 text-xs text-zinc-700">
                                  {formatAnswer(q.answer)}
                                </pre>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
