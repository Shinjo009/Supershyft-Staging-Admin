import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight, Loader2 } from "lucide-react";
import {
  campJourneyApi,
  getApiError,
  type CampJourneyLine,
  type CampJourneyResponse,
  type CampJourneyStatus,
  type CampJourneyStep,
  type CampJourneyStepState,
} from "../../lib/api";
import { StepTracker } from "../journey/JourneyStepTracker";
import {
  CAMP_JOURNEY_STATUS_LABEL,
  CAMP_STEP_STATE_LABEL,
  campHeaderChips,
  campRightText,
  defaultCampStep,
  formatCount,
} from "./campJourneyUtils";

const STATUS_DOT: Record<CampJourneyStatus, string> = {
  completed: "bg-green-500",
  in_progress: "bg-amber-500",
  not_started: "bg-zinc-300",
};

const STEP_STATE_TEXT: Record<CampJourneyStepState, string> = {
  completed: "text-green-600",
  in_progress: "text-amber-600",
  pending: "text-zinc-400",
};

function LineIcon({ line }: { line: CampJourneyLine }) {
  if (line.state === "done") {
    return <Check className="h-4 w-4 shrink-0 text-green-600" role="img" aria-label="done" />;
  }
  if (line.state === "partial") {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center" role="img" aria-label="in progress">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      </span>
    );
  }
  return (
    <span className="flex h-4 w-4 shrink-0 items-center justify-center" role="img" aria-label="not yet">
      <span className="h-2 w-2 rounded-full border-[1.5px] border-amber-500" />
    </span>
  );
}

function LineRight({ line }: { line: CampJourneyLine }) {
  const text = campRightText(line.right);
  if (!text) return null;
  return (
    <span className="shrink-0 text-xs tabular-nums text-zinc-500" data-testid={`camp-journey-line-right-${line.key}`}>
      {text}
    </span>
  );
}

function StepCard({
  step,
  steps,
  onGoto,
  headingRef,
}: {
  step: CampJourneyStep;
  steps: CampJourneyStep[];
  onGoto: (index: number) => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const attention = step.attention;
  return (
    <div className="mt-4 rounded-lg border border-zinc-200 bg-white" data-testid="camp-journey-step-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3
            ref={headingRef}
            tabIndex={-1}
            className="text-sm font-medium text-zinc-900 focus:outline-none"
            data-testid="camp-journey-step-card-name"
          >
            {step.name}
          </h3>
          <span className={`text-xs ${STEP_STATE_TEXT[step.state]}`} data-testid="camp-journey-step-card-state">
            {CAMP_STEP_STATE_LABEL[step.state]}
          </span>
          {step.subtitle ? <span className="text-xs text-zinc-400">{step.subtitle}</span> : null}
        </div>
        <span className="shrink-0 text-xs text-zinc-500" data-testid="camp-journey-step-card-tally">
          {step.done} of {step.total} done
        </span>
      </div>
      <ul className="divide-y divide-zinc-50">
        {step.lines.map((line) => (
          <li
            key={line.key}
            className="flex items-start gap-3 px-4 py-2.5 text-sm"
            data-testid={`camp-journey-line-${line.key}`}
            data-state={line.state}
          >
            <span className="mt-0.5">
              <LineIcon line={line} />
            </span>
            <span className="min-w-0 flex-1 break-words">
              <span className="text-zinc-700">{line.text}</span>
              {line.sub ? (
                <span className="mt-0.5 block text-xs text-zinc-500" data-testid={`camp-journey-line-sub-${line.key}`}>
                  {line.sub}
                </span>
              ) : null}
            </span>
            <LineRight line={line} />
          </li>
        ))}
      </ul>
      {attention ? (
        <div className="border-t border-zinc-100 px-4 py-3" data-testid="camp-journey-attention">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
            Needs attention
          </h4>
          {attention.length === 0 ? (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-zinc-600" data-testid="camp-journey-attention-empty">
              <Check className="h-4 w-4 text-green-600" aria-hidden />
              Nothing pending.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {attention.map((item) => {
                const target = item.goto ? steps.findIndex((s) => s.key === item.goto) : -1;
                const content = (
                  <>
                    <span className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums text-red-700">
                      {formatCount(item.n)}
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-zinc-700">{item.text}</span>
                    {target >= 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-zinc-500 group-hover:text-zinc-800">
                        {steps[target].name}
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    ) : null}
                  </>
                );
                return (
                  <li key={item.key} data-testid={`camp-journey-attention-${item.key}`}>
                    {target >= 0 ? (
                      <button
                        type="button"
                        onClick={() => onGoto(target)}
                        className="group flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                        aria-label={`${formatCount(item.n)} ${item.text}. Open ${steps[target].name}`}
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="flex items-center gap-3 px-2 py-1.5">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function CampJourneyTab({ engagementId }: { engagementId: number }) {
  const [data, setData] = useState<CampJourneyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const defaultApplied = useRef<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const load = useCallback(
    async (isActive: () => boolean) => {
      setLoading(true);
      setError(null);
      try {
        const res = await campJourneyApi.get(engagementId);
        if (!isActive()) return;
        const payload = res.data.data;
        setData(payload);
        // Open the default step once per engagement; Try again keeps the admin's choice.
        if (defaultApplied.current !== engagementId) {
          defaultApplied.current = engagementId;
          setSelected(payload.journey ? defaultCampStep(payload.journey.steps) : null);
        }
      } catch (err) {
        if (isActive()) setError(getApiError(err));
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [engagementId]
  );

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const goto = (index: number) => {
    setSelected(index);
    // Move focus to the opened card so keyboard and screen reader users land on it.
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16" role="status" aria-live="polite" data-testid="camp-journey-loading">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" aria-hidden />
        <span className="sr-only">Loading camp journey</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        role="alert"
        data-testid="camp-journey-error"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={() => void load(() => true)}
          className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) return null;

  if (!data.applies || !data.journey) {
    return (
      <p
        className="rounded-xl border border-zinc-200 bg-white px-4 py-6 text-sm text-zinc-500"
        data-testid="camp-journey-unavailable"
      >
        {data.reason ?? "Camp Journey is not available for this engagement."}
      </p>
    );
  }

  const { header, journey } = data;
  const steps = journey.steps;
  const current = selected != null ? steps[selected] : null;

  return (
    <section className="rounded-xl border border-zinc-200 bg-white" data-testid="camp-journey" aria-labelledby="camp-journey-title">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 px-4 py-3">
        <div className="min-w-0">
          <h2 id="camp-journey-title" className="text-sm font-semibold text-zinc-900">
            Camp Journey
          </h2>
          <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Camp setup" data-testid="camp-journey-chips">
            {campHeaderChips(header).map((chip) => (
              <li key={chip} className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-700">
                {chip}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-xs text-zinc-500" data-testid="camp-journey-participants">
            {formatCount(header.participants)} participants
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-700" data-testid="camp-journey-status">
            <span className={`h-2 w-2 rounded-full ${STATUS_DOT[journey.status]}`} aria-hidden />
            {CAMP_JOURNEY_STATUS_LABEL[journey.status]}
          </span>
        </div>
      </div>

      <div className="px-4 py-4">
        <StepTracker
          steps={steps}
          selected={selected}
          onSelect={setSelected}
          stateLabel={CAMP_STEP_STATE_LABEL}
          testIdPrefix="camp-journey"
          ariaLabel="Camp journey steps"
        />
        {current ? <StepCard step={current} steps={steps} onGoto={goto} headingRef={headingRef} /> : null}
      </div>
    </section>
  );
}
