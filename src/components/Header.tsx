"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { setState, useApp } from "@/lib/store";

const NAV = [
  { href: "/tour", label: "Tour" },
  { href: "/seeker", label: "Book a test" },
  { href: "/gateway", label: "Gateway" },
  { href: "/provider/small-lab", label: "Small lab" },
  { href: "/admin", label: "District" },
  { href: "/ownership", label: "Ownership" },
  { href: "/about", label: "About" },
  { href: "/map", label: "Deck map" },
];

const LANG_SHORT: { code: Lang; short: string; name: string }[] = [
  { code: "en", short: "EN", name: "English" },
  { code: "hi", short: "हिं", name: "हिन्दी" },
  { code: "mr", short: "मरा", name: "मराठी" },
];

export default function Header() {
  const path = usePathname();
  const { lang, largeText } = useApp();
  const scroller = useRef<HTMLUListElement>(null);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("large-text", largeText);
  }, [largeText]);

  // Keep the active tab in view on narrow screens, without scrolling the page.
  useEffect(() => {
    const ul = scroller.current;
    const active = ul?.querySelector<HTMLElement>("[aria-current=page]");
    if (!ul || !active) return;
    const left = active.offsetLeft - (ul.clientWidth - active.offsetWidth) / 2;
    ul.scrollTo({ left: Math.max(0, left), behavior: "instant" as ScrollBehavior });
    setAtEnd(ul.scrollLeft + ul.clientWidth >= ul.scrollWidth - 4);
  }, [path]);

  return (
    <header className="sticky top-0 z-40 bg-primary text-white shadow-sm">
      {/* Row sized in px, not rem, so the large-text mode never pushes it past 375px. */}
      <div className="mx-auto flex h-[52px] max-w-5xl items-center gap-[8px] px-[16px]">
        <Link href="/tour" className="shrink-0 rounded-md text-[16px] leading-[24px] font-bold tracking-[-0.02em] whitespace-nowrap">
          UHI Lab Connect
        </Link>
        <span
          data-testid="sim-badge"
          className="shrink-0 rounded-md bg-accent px-[8px] py-[2px] text-[14px] leading-[20px] font-bold text-ink"
          title="Simulation with synthetic data. Not an NHA product."
        >
          Simulation<span className="sr-only"> · synthetic data, not an NHA product</span>
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-[6px]" role="group" aria-label="Display settings">
          <label className="sr-only" htmlFor="lang">
            Language
          </label>
          <select
            id="lang"
            value={lang}
            onChange={(e) => setState((s) => ({ ...s, lang: e.target.value as Lang }))}
            // System font for the option labels, so English pages never download the Devanagari web font.
            style={{ fontFamily: "var(--font-inter), system-ui, sans-serif" }}
            className="h-[36px] rounded-control border border-white/40 bg-primary-hover pr-[4px] pl-[8px] text-[14px] font-semibold text-white"
          >
            {LANG_SHORT.map((l) => (
              <option key={l.code} value={l.code} lang={l.code} aria-label={l.name}>
                {l.short}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-pressed={largeText}
            onClick={() => setState((s) => ({ ...s, largeText: !s.largeText }))}
            className={`h-[36px] min-w-[36px] rounded-control border px-[8px] text-[14px] font-bold ${
              largeText ? "border-accent bg-accent text-ink" : "border-white/40 bg-primary-hover text-white"
            }`}
          >
            <span aria-hidden="true">A+</span>
            <span className="sr-only">Large text</span>
          </button>
        </div>
      </div>
      <nav aria-label="Screens" className="mx-auto max-w-5xl">
        <ul
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
          }}
          className={`tab-scroll flex h-11 overflow-x-auto px-2 ${atEnd ? "at-end" : ""}`}
        >
          {NAV.map((n) => {
            const active = path === n.href;
            return (
              <li key={n.href} className="shrink-0">
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-11 items-center border-b-[3px] px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-[120ms] ${
                    active ? "border-accent text-white" : "border-transparent text-primary-tint hover:border-white/50 hover:text-white"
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
