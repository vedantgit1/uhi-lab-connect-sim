import { Fraunces } from "next/font/google";
import Home from "@/components/Home";
import Tour from "@/components/Tour";

const display = Fraunces({ subsets: ["latin"], weight: ["600"], style: ["normal", "italic"], display: "swap", variable: "--font-display" });

export const metadata = {
  title: { absolute: "UHI Lab Connect · book any verified lab over India's open health network (simulation)" },
  description:
    "A working simulation of lab-test discovery and booking over India's Unified Health Interface: registry-checked labs, locked quotes, patient-controlled consent. Synthetic data only.",
};

export default function Page() {
  return (
    <div className={display.variable}>
      <Home />
      <div className="mx-auto max-w-5xl">
        <Tour />
      </div>
    </div>
  );
}
