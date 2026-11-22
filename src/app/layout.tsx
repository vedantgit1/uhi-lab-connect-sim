import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import Header from "@/components/Header";
import "./globals.css";

// Inter is the base sans. Noto Sans Devanagari covers Hindi and Marathi; it is not
// preloaded, so English-only visits never download it.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], display: "swap", preload: false, variable: "--font-deva" });

export const metadata: Metadata = {
  title: { default: "UHI Lab Connect (simulation)", template: "%s · UHI Lab Connect (simulation)" },
  description:
    "A labelled simulation of lab-test discovery and booking over India's Unified Health Interface. Synthetic data only.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0F4C47" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${deva.variable}`}>
      <body className="min-h-screen antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-control focus:bg-surface focus:p-3 focus:font-semibold"
        >
          Skip to content
        </a>
        <Header />
        <main id="main" className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6">
          {children}
        </main>
        <footer className="border-t border-border bg-surface">
          <div className="mx-auto max-w-5xl px-4 py-6 text-sm leading-relaxed text-muted">
            <p>
              <strong className="text-ink">Simulation for a policy brief.</strong> Synthetic data only: no real patients, ABHA numbers, labs or
              payments. Not an NHA or ABDM product.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
