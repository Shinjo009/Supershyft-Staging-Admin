import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, ChevronDown, ChevronLeft, ChevronUp, Loader2, X } from "lucide-react";
import {
  getApiError,
  participantJourneyApi,
  type UserJourneyEngagement,
  type UserJourneyLine,
  type UserJourneyNotificationItem,
  type UserJourneyResponse,
  type UserJourneyStatus,
  type UserJourneyStep,
  type UserJourneyStepState,
} from "../../lib/api";
import {
  JOURNEY_STATUS_LABEL,
  STEP_STATE_LABEL,
  defaultOpenEngagementId,
  defaultSelectedStep,
  engagementSubtitleParts,
  formatJourneyTime,
  lineRightText,
} from "./userJourneyUtils";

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

function StepCircle({ state }: { state: UserJourneyStepState }) {
  if (state === "completed") {
    return (
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-green-300 bg-white">
        <Check className="h-3 w-3 text-green-600" strokeWidth={3} />
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-red-400 bg-white">
        <X className="h-3 w-3 text-red-600" strokeWidth={3} />
      </span>
    );
  }
  if (state === "in_progress") {
    return (
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-amber-300 bg-white ring-4 ring-amber-100">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
      </span>
    );
  }
  return <span className="block h-[22px] w-[22px] rounded-full border-2 border-zinc-200 bg-white" />;
}

function StepTracker({
  steps,
  selected,
  onSelect,
}: {
  steps: UserJourneyStep[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="overflow-x-auto pb-1">
      <ol className="relative flex min-w-[560px]" data-testid="journey-tracker">
        {steps.map((step, i) => (
          <li key={step.name} className="relative flex flex-1 flex-col items-center">
            {i > 0 ? (
              <span aria-hidden className="absolute right-1/2 top-[10px] h-px w-full bg-zinc-200" />
            ) : null}
            <button
              type="button"
              onClick={() => onSelect(i)}
              className="relative z-10 flex flex-col items-center gap-1.5 rounded-md px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
              aria-pressed={selected === i}
              aria-label={`${step.name}: ${STEP_STATE_LABEL[step.state]}`}
              data-testid={`journey-step-${i}`}
              data-state={step.state}
            >
              <StepCircle state={step.state} />
              <span
                className={
                  "text-[11px] sm:text-xs text-center leading-tight " +
                  (selected === i ? "font-medium text-zinc-900" : "text-zinc-500")
                }
              >
                {step.name}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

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

function EngagementRow({
  engagement,
  open,
  onToggle,
}: {
  engagement: UserJourneyEngagement;
  open: boolean;
  onToggle: () => void;
}) {
  const journey = engagement.journey;
  const [selected, setSelected] = useState<number | null>(() =>
    journey ? defaultSelectedStep(journey.steps) : null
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
        </div>
      ) : null}
    </section>
  );
}

export function ParticipantJourneyPage() {
  const { userId: userIdParam } = useParams<{ userId: string }>();
  const userId = Number(userIdParam);
  const navigate = useNavigate();
  const [data, setData] = useState<UserJourneyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<Set<number>>(new Set());

  // Rows opened by default only once per user, so a later (or duplicate) response never
  // collapses a row the admin opened.
  const defaultsAppliedFor = useRef<number | null>(null);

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
        const res = await participantJourneyApi.engagementJourneys(userId);
        if (!isActive()) return;
        const payload = res.data.data;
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
    [userId]
  );

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate("/users");
  };

  const user = data?.user;
  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(" ") || "User";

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
      {user ? (
        <p className="mt-1 text-xs text-zinc-500" data-testid="journey-user-line">
          {[fullName, user.phone, String(user.user_id)].filter(Boolean).join("  ·  ")}
        </p>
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
            />
          ))
        )}
      </div>
    </div>
  );
}
