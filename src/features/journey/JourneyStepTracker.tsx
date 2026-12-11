import { useEffect, useRef, type KeyboardEvent } from "react";
import { Check, X } from "lucide-react";

/** Step states shared by the User Journey page and the Camp Journey tab. */
export type JourneyStepState = "completed" | "in_progress" | "pending" | "failed";

export function StepCircle({ state }: { state: JourneyStepState }) {
  if (state === "completed") {
    return (
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-green-300 bg-white">
        <Check className="h-3 w-3 text-green-600" strokeWidth={3} aria-hidden />
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-red-400 bg-white">
        <X className="h-3 w-3 text-red-600" strokeWidth={3} aria-hidden />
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

type TrackerStep = { name: string; state: JourneyStepState; subtitle?: string | null };

/**
 * Horizontal step tracker. Each step is a button; Left and Right arrow keys move between steps
 * (Home / End jump to the ends), so the tracker works without a mouse.
 */
export function StepTracker({
  steps,
  selected,
  onSelect,
  stateLabel,
  testIdPrefix = "journey",
  ariaLabel = "Journey steps",
}: {
  steps: TrackerStep[];
  selected: number | null;
  onSelect: (index: number) => void;
  stateLabel: Record<JourneyStepState, string>;
  testIdPrefix?: string;
  ariaLabel?: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const scroller = useRef<HTMLDivElement | null>(null);

  // On narrow screens the tracker scrolls sideways: keep the selected step in view.
  useEffect(() => {
    const box = scroller.current;
    const btn = selected != null ? buttons.current[selected] : null;
    if (!box || !btn || box.scrollWidth <= box.clientWidth) return;
    // Position of the button inside the scrolled content (offsetLeft is relative to its <li>).
    const center =
      btn.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft + btn.offsetWidth / 2;
    box.scrollLeft = Math.max(0, center - box.clientWidth / 2);
  }, [selected, steps.length]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = Math.min(index + 1, steps.length - 1);
    else if (event.key === "ArrowLeft") next = Math.max(index - 1, 0);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = steps.length - 1;
    if (next == null || next === index) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    onSelect(next);
  };

  return (
    <div ref={scroller} className="overflow-x-auto pb-1" data-testid={`${testIdPrefix}-tracker-scroll`}>
      <ol className="relative flex min-w-[560px]" aria-label={ariaLabel} data-testid={`${testIdPrefix}-tracker`}>
        {steps.map((step, i) => (
          <li key={`${step.name}-${i}`} className="relative flex flex-1 flex-col items-center">
            {i > 0 ? (
              <span aria-hidden className="absolute right-1/2 top-[10px] h-px w-full bg-zinc-200" />
            ) : null}
            <button
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              onClick={() => onSelect(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className="relative z-10 flex flex-col items-center gap-1.5 rounded-md px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
              aria-pressed={selected === i}
              aria-label={`${step.name}: ${stateLabel[step.state]}`}
              data-testid={`${testIdPrefix}-step-${i}`}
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
              {step.subtitle ? (
                <span className="hidden text-[10px] leading-tight text-zinc-400 sm:block">{step.subtitle}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
