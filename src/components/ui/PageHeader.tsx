// Page title block shared by every screen. Server-safe: no hooks, no client JS.
import type { ReactNode } from "react";

export default function PageHeader({
  eyebrow,
  title,
  children,
  aside,
}: {
  eyebrow?: string;
  title: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-border pb-5">
      <div className="min-w-0 max-w-[65ch]">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="h1">{title}</h1>
        {children && <div className="mt-2 text-base leading-relaxed text-muted">{children}</div>}
      </div>
      {aside}
    </header>
  );
}
