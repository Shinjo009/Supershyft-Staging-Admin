import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/**
 * Inline link to a related record (user, engagement, camp, package…).
 * Stops the click from also triggering the surrounding table row's own click.
 */
export function EntityLink({
  to,
  children,
  title,
  className = "",
}: {
  to: string | null | undefined;
  children: ReactNode;
  title?: string;
  className?: string;
}) {
  if (!to) return <>{children}</>;
  return (
    <Link
      to={to}
      title={title}
      onClick={(e) => e.stopPropagation()}
      className={`text-inherit underline decoration-zinc-300 underline-offset-2 hover:decoration-zinc-900 hover:text-zinc-900 ${className}`}
    >
      {children}
    </Link>
  );
}
