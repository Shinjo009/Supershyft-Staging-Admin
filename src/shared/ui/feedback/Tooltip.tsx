import { cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  shift,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
  type Placement,
} from "@floating-ui/react";
import { HelpCircle } from "lucide-react";

type TooltipProps = {
  /** What the tooltip says. Keep it to one or two short sentences. */
  content: ReactNode;
  /** A single focusable element (button, link, icon wrapper). */
  children: ReactElement;
  placement?: Placement;
  /** Delay before showing, in ms. */
  delay?: number;
  disabled?: boolean;
};

/**
 * Accessible tooltip: shows on hover and on keyboard focus, closes on Escape.
 * Use instead of the native `title` attribute, which is slow, unstyled and invisible on touch.
 */
export function Tooltip({ content, children, placement = "top", delay = 150, disabled }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState<Element | null>(null);
  const [floating, setFloating] = useState<HTMLElement | null>(null);
  const { floatingStyles, context } = useFloating({
    elements: { reference, floating },
    open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  });
  const hover = useHover(context, { delay: { open: delay, close: 0 }, move: false });
  const focus = useFocus(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "tooltip" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);

  if (disabled || content == null || content === "" || !isValidElement(children)) return children;

  const child = children as ReactElement<Record<string, unknown>>;
  return (
    <>
      {cloneElement(child, getReferenceProps({ ref: setReference, ...child.props }))}
      {open ? (
        <FloatingPortal>
          <div
            ref={setFloating}
            style={floatingStyles}
            {...getFloatingProps()}
            className="z-[100] max-w-xs rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs leading-snug text-white shadow-lg pointer-events-none"
          >
            {content}
          </div>
        </FloatingPortal>
      ) : null}
    </>
  );
}

/** Small "?" icon that explains a field or a section in plain words. */
export function HelpTip({
  children,
  label = "What is this?",
  className = "",
  placement = "top",
}: {
  children: ReactNode;
  label?: string;
  className?: string;
  placement?: Placement;
}) {
  return (
    <Tooltip content={children} placement={placement} delay={50}>
      <button
        type="button"
        aria-label={label}
        onClick={(e) => e.preventDefault()}
        className={`inline-flex items-center justify-center align-middle rounded-full text-zinc-400 hover:text-zinc-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${className}`}
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden />
      </button>
    </Tooltip>
  );
}

/**
 * Form label with optional help tip and a one-line hint underneath.
 * `hint` is always visible (for things people get wrong); `help` hides behind the "?" icon.
 */
export function FieldLabel({
  htmlFor,
  children,
  required,
  optional,
  help,
  hint,
  className = "",
}: {
  htmlFor?: string;
  children: ReactNode;
  required?: boolean;
  optional?: boolean;
  help?: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`mb-1 ${className}`}>
      <div className="flex items-center gap-1.5">
        <label htmlFor={htmlFor} className="text-sm font-medium text-zinc-800">
          {children}
          {required ? <span className="ml-0.5 text-red-500" aria-hidden>*</span> : null}
          {optional ? <span className="ml-1 text-xs font-normal text-zinc-400">(optional)</span> : null}
        </label>
        {help ? <HelpTip>{help}</HelpTip> : null}
      </div>
      {hint ? <p className="mt-0.5 text-xs text-zinc-500">{hint}</p> : null}
    </div>
  );
}
