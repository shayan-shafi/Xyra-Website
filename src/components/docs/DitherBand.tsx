"use client";

import Dither from "@/components/how/Dither";

// A still horizon of the site's dither texture: rolling hills of ink that fade
// upward. Drawn once (no animation), so it costs nothing after load.
const hills = (u: number, v: number) => {
  const crest = 0.55 + 0.18 * Math.sin(u * 7.1) + 0.09 * Math.sin(u * 17.3 + 1.2) + 0.05 * Math.sin(u * 41 + 0.4);
  const depth = v - (1 - crest) * 0.9;
  return Math.max(0, Math.min(0.9, depth * 1.35));
};

export default function DitherBand({ className = "" }: { className?: string }) {
  return (
    <div className={`h-24 w-full opacity-[0.16] sm:h-28 ${className}`}>
      <Dither field={hills} cell={3} />
    </div>
  );
}
