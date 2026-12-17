"use client";

// ─── shared stickers ─────────────────────────────────────────────────────────
// Pieces of the canvas that show up in more than one place: the app's
// RecordingWave pill, the connector scraps row, hand-drawn arrows, and the
// agent tiles for the "your world feeds anything that works for you" diagram.

import { CONNECTOR_SCRAPS } from "@/components/PhoneCanvas";
import { TornSticker } from "./TornSticker";

// RecordingWave (dark): ✕ · live bars · ✓
export function RecordingPillSticker() {
  return (
    <div className="flex items-center gap-1.5 rounded-full pl-1.5 pr-1.5 py-1.5 shadow-[0_4px_14px_rgba(0,0,0,0.12)]" style={{ background: "#2A2A2E" }}>
      <span className="flex items-center justify-center w-7 h-7 rounded-full bg-white/15 text-white text-[11px] leading-none">✕</span>
      <span className="flex items-center gap-[2px] h-4 px-1">
        {Array.from({ length: 18 }, (_, i) => (
          <span
            key={i}
            className={i >= 6 ? "xyra-rec-bar w-[2px] rounded-full bg-white/90" : "w-[2px] h-[2px] rounded-full bg-white/90"}
            style={i >= 6 ? { animationDelay: `${((i * 7) % 9) / 10}s`, animationDuration: `${0.7 + ((i * 3) % 5) * 0.08}s` } : undefined}
          />
        ))}
      </span>
      <span className="flex items-center justify-center w-7 h-7 rounded-full bg-white text-[#1C1C1E] text-[12px] leading-none">✓</span>
    </div>
  );
}

// The four torn connector scraps in a row (same spec as the hero's).
export function ConnectorScrapsRow({ scale = 1 }: { scale?: number }) {
  return (
    <div className="flex items-center origin-left" style={{ gap: 6 * scale, transform: `scale(${scale})` }}>
      {CONNECTOR_SCRAPS.map((c) => (
        <TornSticker key={c.src} seed={c.seed} jx={9} jy={9} rotate={c.rotate} style={{ width: c.w, height: c.h }} innerStyle={{ padding: 7 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={c.src} alt={c.alt} className="block w-full h-auto" style={{ mixBlendMode: "multiply" }} draggable={false} />
        </TornSticker>
      ))}
    </div>
  );
}

// A thick marker arrow, slightly bowed so it reads hand-drawn. `bow` > 0 arcs
// upward, < 0 downward; the head always points right — rotate the element to aim it.
export function HandArrow({ width = 160, bow = 0, className = "" }: { width?: number; bow?: number; className?: string }) {
  const h = 60, y = 30;
  return (
    <svg width={width} height={h} viewBox="0 0 180 60" fill="none" stroke="#111" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={`M6 ${y} C 50 ${y - bow}, 110 ${y - bow * 0.6}, 166 ${y}`} />
      <path d={`M146 ${y - 15} L170 ${y} L148 ${y + 15}`} />
    </svg>
  );
}

// The AIs' logos live in ./agentMarks, so the hero can load them alone.
export { AGENT_NAMES, AgentMark, AgentTile, READERS, type AgentName } from "./agentMarks";
