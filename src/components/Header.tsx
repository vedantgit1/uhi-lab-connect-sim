"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { LANGS, type Lang } from "@/lib/i18n";
import { setState, useApp } from "@/lib/store";

const NAV = [
  { href: "/tour", label: "Tour" },
  { href: "/seeker", label: "Seeker" },
  { href: "/gateway", label: "Gateway" },
  { href: "/provider/small-lab", label: "Small lab" },
  { href: "/admin", label: "District" },
  { href: "/ownership", label: "Ownership" },
  { href: "/about", label: "About" },
  { href: "/map", label: "Deck map" },
];

export default function Header() {
  const path = usePathname();
  const { lang, largeText } = useApp();

  useEffect(() => {
    document.documentElement.classList.toggle("large-text", largeText);
  }, [largeText]);

  return (
    <header className="sticky top-0 z-40 border-b border-teal-950 bg-teal-900 text-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
        <Link href="/tour" className="text-base font-bold tracking-tight">
          UHI Lab Connect
        </Link>
        <span
          data-testid="sim-badge"
          className="rounded-md bg-amber-300 px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-slate-950"
        >
          Simulation · synthetic data
        </span>
        <div className="ml-auto flex items-center gap-2">
          <label className="sr-only" htmlFor="lang">
            Language
          </label>
          <select
            id="lang"
            value={lang}
            onChange={(e) => setState((s) => ({ ...s, lang: e.target.value as Lang }))}
            className="min-h-9 rounded-md border border-teal-700 bg-teal-950 px-2 text-sm text-white"
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-pressed={largeText}
            onClick={() => setState((s) => ({ ...s, largeText: !s.largeText }))}
            className="min-h-9 rounded-md border border-teal-700 bg-teal-950 px-2 text-sm font-semibold"
          >
            <span aria-hidden="true">A+</span>
            <span className="sr-only">Large text</span>
          </button>
        </div>
      </div>
      <nav aria-label="Screens" className="mx-auto max-w-5xl overflow-x-auto px-2">
        <ul className="flex gap-1 pb-2 text-sm">
          {NAV.map((n) => {
            const active = path === n.href;
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`block whitespace-nowrap rounded-md px-2.5 py-1.5 font-semibold ${
                    active ? "bg-white text-teal-950" : "text-teal-50 hover:bg-teal-800"
                  }`}
                >
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
