import Home from "@/components/Home";
import Tour from "@/components/Tour";

export const metadata = {
  title: { absolute: "UHI Lab Connect · book any verified lab over India's open health network (simulation)" },
  description:
    "A working simulation of lab-test discovery and booking over India's Unified Health Interface: registry-checked labs, locked quotes, patient-controlled consent. Synthetic data only.",
};

export default function Page() {
  return (
    <Home>
      <Tour />
    </Home>
  );
}
