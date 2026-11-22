import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl space-y-4 py-8">
      <p className="eyebrow">404</p>
      <h1 className="h1">There is no screen at this address</h1>
      <p className="muted">This simulation has eight screens. The tour links to all of them.</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/tour" className="btn">
          Go to the tour
        </Link>
        <Link href="/seeker" className="btn-secondary">
          Book a test
        </Link>
      </div>
    </div>
  );
}
