import type { Metadata, Viewport } from "next";
import Header from "@/components/Header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "UHI Lab Connect (simulation)", template: "%s · UHI Lab Connect (simulation)" },
  description:
    "A labelled simulation of lab-test discovery and booking over India's Unified Health Interface. Synthetic data only.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#134e4a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
          Skip to content
        </a>
        <Header />
        <main id="main" className="mx-auto w-full max-w-5xl px-4 pb-16 pt-4">
          {children}
        </main>
        <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-slate-700">
          Simulation for a policy brief. Synthetic data only: no real patients, ABHA numbers, labs or payments. Not an
          NHA or ABDM product.
        </footer>
      </body>
    </html>
  );
}
