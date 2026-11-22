// Page skeleton for a future data-backed screen. NOT wired up as src/app/loading.tsx:
// every screen here is static, and a root loading.tsx wraps each page in a Suspense
// boundary whose reveal was measured to delay first content from ~0.1 s to ~1.9 s.
export default function PageSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-6">
      <span className="sr-only">Loading the screen</span>
      <div className="space-y-3 border-b border-border pb-5" aria-hidden="true">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton h-8 w-3/4 max-w-md" />
        <div className="skeleton h-4 w-full max-w-xl" />
      </div>
      <div className="card space-y-3" aria-hidden="true">
        <div className="skeleton h-6 w-1/2" />
        <div className="skeleton h-11 w-full" />
        <div className="skeleton h-11 w-full" />
        <div className="skeleton h-11 w-40" />
      </div>
    </div>
  );
}
