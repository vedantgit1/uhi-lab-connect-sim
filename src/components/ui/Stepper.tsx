// Compact progress indicator: "Step 3 of 8 · Compare" plus a bar on phones,
// the full list of steps from sm up. Server-safe.
export default function Stepper({ steps, current, label = "Progress" }: { steps: string[]; current: number; label?: string }) {
  const n = steps.length;
  const i = Math.min(Math.max(current, 0), n - 1);
  return (
    <nav aria-label={label}>
      <p className="flex items-baseline justify-between gap-2 text-sm font-semibold text-ink">
        <span>
          Step {i + 1} of {n} <span className="text-subtle">·</span> {steps[i]}
        </span>
        <span className="hidden text-subtle sm:inline">{Math.round(((i + 1) / n) * 100)}%</span>
      </p>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-border" aria-hidden="true">
        <div className="h-2 origin-left rounded-full bg-primary transition-[width] duration-[320ms] ease-standard" style={{ width: `${((i + 1) / n) * 100}%` }} />
      </div>
      <ol className="mt-2 hidden flex-wrap gap-x-4 gap-y-1 text-sm sm:flex">
        {steps.map((s, k) => (
          <li key={s} aria-current={k === i ? "step" : undefined} className={k === i ? "font-semibold text-primary" : k < i ? "text-muted" : "text-subtle"}>
            {k < i && <span aria-hidden="true">✓ </span>}
            {s}
          </li>
        ))}
      </ol>
    </nav>
  );
}
