"use client";

// ─── HowItWorks ──────────────────────────────────────────────────────────────
// Under the logo rows. First the token panel: a heavy user's whole brain
// loaded into every chat vs the index + one shelf an ai actually reads, with
// the measured benchmarks under it. Then how xyra works: four steps on the
// left drive one live stage on the right (connect an ai → say one line → the
// brain fills → another ai already knows you); it plays on its own while it's
// on screen and any step can be clicked. The new look: one sans (Schibsted
// Grotesk), big numbers with grey units, the dither as the one texture. The
// stage shows the hero's made-up UT junior; the token panel uses counts (never
// content) measured on one real brain.

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { track } from "@/lib/analytics";
import StartButton from "@/components/StartButton";
import { useSectionView } from "@/lib/useSectionView";
import { AgentMark, AGENT_NAMES, type AgentName } from "../hero/stickers";
import { MEMORY_COUNT } from "../hero/heroWorld";
import Dither from "./Dither";

const SANS = "font-[family-name:var(--font-schibsted)]";
const INK = "#141414";
const EASE = [0.22, 1, 0.36, 1] as const;

const ASK = "send everything you know about me to xyra.";

type StepId = "connect" | "ask" | "fill" | "every";
const STEPS: { id: StepId; title: string; body: string; ms: number }[] = [
  { id: "connect", title: "connect your ai", body: "one click in settings. claude, chatgpt, gemini, perplexity, grok and muse all connect the same way.", ms: 3800 },
  { id: "ask", title: "say one line", body: "tell it to send everything it knows about you to xyra. that's the whole import.", ms: 5400 },
  { id: "fill", title: "import your tools", body: "connect granola, google calendar, wispr flow or canvas, and what's in them files itself onto your shelves. any agent on mcp can write to it too.", ms: 5800 },
  { id: "every", title: "every ai knows you", body: "open hermes, or any ai you connect. it reads the same brain and already knows what's next.", ms: 9200 },
];

const NAMES: Record<AgentName, string> = {
  claude: "claude", chatgpt: "chatgpt", gemini: "gemini", perplexity: "perplexity", grok: "grok", muse: "muse",
};

// what the connected tools drop in on top of the claude import, all for the
// hero's made-up UT junior (the stage is labelled "example brain")
const TOOL_ARRIVALS: [text: string, shelf: string, via: string][] = [
  ["ship receipt scanning before demo day", "side project", "granola"],
  ["coffee chat with sam from stripe, thu 3pm", "schedule", "google calendar"],
  ["econ 341 problem set due friday", "classes", "canvas"],
  ["wants to run a 5k in march", "goals", "wispr flow"],
  ["pm internship: round two next week", "career", "granola"],
  ["midterm in econ 341, oct 14", "classes", "canvas"],
];
const TOOL_ADDS = 46;
// Real app icons only: granola + wispr from the app's mobile/assets/connectors
// (marked real there); google calendar + canvas supplied by Shayan 2026-12-01
// (canvas cropped to its mark on white). A tool without one shows its name.
const TOOL_ICONS: Record<string, string> = {
  granola: "/assets/connectors/granola.png",
  "wispr flow": "/assets/connectors/wispr.png",
  "google calendar": "/assets/connectors/google-calendar.png",
  canvas: "/assets/connectors/canvas.png",
};

export const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts 1..n through the given moments (ms after mount); everything at once when motion is reduced. */
function useBeats(times: number[]): number {
  const [n, setN] = useState(0);
  const key = times.join(",");
  useEffect(() => {
    if (still()) { setN(times.length); return; }
    const t = times.map((ms, i) => window.setTimeout(() => setN(i + 1), ms));
    return () => t.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return n;
}

/** 0 → 1 over `ms` once `on`, eased out. */
function useProgress(on: boolean, ms: number, delay = 0): number {
  const [p, setP] = useState(0);
  useEffect(() => {
    if (!on) return;
    if (still()) { setP(1); return; }
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      setP(1 - Math.pow(1 - k, 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, ms, delay]);
  return p;
}

function Typed({ text, on, speed = 28 }: { text: string; on: boolean; speed?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    if (still()) { setN(text.length); return; }
    const t = window.setInterval(() => setN((k) => { if (k >= text.length) { window.clearInterval(t); return k; } return k + 1; }), speed);
    return () => window.clearInterval(t);
  }, [on, text, speed]);
  return (
    <span className="relative inline-block">
      <span className="invisible">{text}</span>
      <span className="absolute inset-0" aria-hidden>{text.slice(0, n)}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** A filling bar in dither: solid behind the edge, a soft dithered falloff ahead of it. */
const barField = (p: number) => (u: number, v: number) => {
  const body = 0.98 - 0.42 * v;
  if (u <= p - 0.06) return body;
  if (u <= p) return body * (0.55 + 0.45 * ((p - u) / 0.06));
  const d = (u - p) / 0.1;
  return d < 1 ? 0.3 * (1 - d) : 0.05;
};

// ── the stage's four scenes ──────────────────────────────────────────────────

function ConnectScene() {
  const beat = useBeats([900]);
  return (
    <div className="flex h-full flex-col">
      <div className="text-[15px] text-[#6b6a68]">settings · connected ais</div>
      <ul className="mt-5 divide-y divide-black/[0.07] border-y border-black/[0.07]">
        {AGENT_NAMES.map((a) => {
          const on = a === "claude" && beat >= 1;
          return (
            <li key={a} className="flex h-[52px] items-center gap-3.5">
              <AgentMark name={a} size={20} />
              <span className="text-[17px] text-[#141414]">{NAMES[a]}</span>
              <span
                className={`ml-auto inline-flex h-8 items-center rounded-full px-3.5 text-[14px] transition-colors duration-500 ${
                  on ? "bg-[#141414] text-white" : "border border-black/12 text-[#6b6a68]"
                }`}
              >
                {on ? "connected" : "connect"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AskScene() {
  const beat = useBeats([200, 1900, 3400]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 text-[15px] text-[#6b6a68]"><AgentMark name="claude" size={16} />claude</div>
      <div className="mt-auto flex flex-col gap-4 pb-2">
        <div className={`max-w-[85%] self-end rounded-[22px] rounded-br-md bg-[#141414] px-5 py-3.5 text-[19px] leading-snug text-white transition-opacity duration-300 ${beat >= 1 ? "opacity-100" : "opacity-0"}`}>
          <Typed text={ASK} on={beat >= 1} />
        </div>
        <div className={`flex items-center gap-2.5 text-[15px] text-[#6b6a68] transition-opacity duration-300 ${beat >= 2 ? "opacity-100" : "opacity-0"}`}>
          <span className={`h-2 w-2 rounded-full ${beat >= 3 ? "bg-[#141414]" : "animate-pulse bg-black/30"}`} />
          xyra · import memories
        </div>
        <div className={`max-w-[85%] self-start rounded-[22px] rounded-bl-md border border-black/[0.08] bg-[#f6f5f2] px-5 py-3.5 text-[19px] leading-snug text-[#141414] transition-opacity duration-500 ${beat >= 3 ? "opacity-100" : "opacity-0"}`}>
          done. {MEMORY_COUNT} memories are in your xyra brain.
        </div>
      </div>
    </div>
  );
}

function FillScene() {
  const p = useProgress(true, 3600, 150);
  const shown = useBeats(TOOL_ARRIVALS.map((_, i) => 300 + i * 520));
  const field = useMemo(() => barField(0.55 + 0.45 * p), [p]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline gap-3">
        <span className="text-[72px] font-medium leading-[0.9] tracking-[-0.045em] text-[#141414] tabular-nums sm:text-[88px]">
          {MEMORY_COUNT + Math.round(TOOL_ADDS * p)}
        </span>
        <span className="text-[28px] font-medium tracking-[-0.02em] text-[#8e8c88] sm:text-[34px]">memories</span>
        <span className="ml-auto text-[15px] text-[#6b6a68] tabular-nums">+{Math.round(TOOL_ADDS * p)} from your tools</span>
      </div>
      <div className="mt-5 h-[30px] w-full">
        <Dither field={field} frame={p} cell={3} label={`${MEMORY_COUNT + Math.round(TOOL_ADDS * p)} memories after importing tools`} />
      </div>
      <ul className="mt-6 flex flex-col">
        {TOOL_ARRIVALS.map(([text, shelf, via], i) => (
          <li
            key={text}
            className={`flex items-center gap-3 border-b border-black/[0.07] py-2.5 transition-all duration-500 ${i < shown ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}
          >
            <span className="min-w-0 flex-1 truncate text-[16px] text-[#141414]">{text}</span>
            <span className="hidden shrink-0 text-[14px] text-[#6b6a68] sm:inline">{shelf}</span>
            {TOOL_ICONS[via] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={TOOL_ICONS[via]} alt={via} title={via} width={24} height={24} className="h-6 w-6 shrink-0 rounded-[6px] ring-1 ring-black/10" />
            ) : (
              <span className="shrink-0 rounded-full border border-black/10 px-2.5 py-0.5 text-[13px] text-[#141414]">{via}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Hermes in its terminal: asked cold, it reads xyra and knows what to build
const TERM = { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" } as const;
const HERMES_ASK = "okay. who am i, what do you know, and what do we need to build next?";
const HERMES_READS = ["xyra_read /", "xyra_read /work/side-project.md", "xyra_read /learning/classes.md"];

function EveryScene() {
  const beat = useBeats([300, 2900, 3500, 4100, 4900]);
  return (
    <div className="-m-7 flex h-[calc(100%+3.5rem)] flex-col sm:-m-10 sm:h-[calc(100%+5rem)]" style={TERM}>
      <div className="flex items-center border-b border-black/[0.08] bg-[#f6f5f2] px-4 py-2.5">
        <span className="flex gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
        </span>
        <span className="flex-1 pr-12 text-center text-[13px] font-semibold text-[#141414]">Hermes Agent</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-5 text-[14px] leading-relaxed text-[#141414] sm:p-7 sm:text-[15px]">
        <div
          aria-hidden
          className="select-none text-[28px] font-black leading-none tracking-[0.06em] text-[#d4a72c] sm:text-[36px]"
          style={{ textShadow: "2px 2px 0 #8a6a12, 3px 3px 0 #5c470c" }}
        >
          HERMES-AGENT
        </div>
        <div className={`flex gap-2 transition-opacity duration-300 ${beat >= 1 ? "opacity-100" : "opacity-0"}`}>
          <span className="shrink-0 text-[#8e8c88]">❯</span>
          <span className="min-w-0"><Typed text={HERMES_ASK} on={beat >= 1} speed={30} /></span>
        </div>
        <div className="flex flex-col gap-0.5">
          {HERMES_READS.map((r, i) => (
            <div key={r} className={`flex items-center gap-2 text-[13px] text-[#6b6a68] transition-opacity duration-300 sm:text-[14px] ${beat >= 2 + i ? "opacity-100" : "opacity-0"}`}>
              <span style={{ color: ACCENT }}>⏺</span>{r}
            </div>
          ))}
        </div>
        <div className={`transition-all duration-500 ${beat >= 5 ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}>
          you&apos;re a junior at UT going for product roles, building a budgeting app on weekends. your granola notes say receipt scanning ships before demo day, so that&apos;s next. start on it?
        </div>
      </div>
    </div>
  );
}

const SCENES: Record<StepId, () => React.JSX.Element> = { connect: ConnectScene, ask: AskScene, fill: FillScene, every: EveryScene };

// ── why it's better: what an ai reads ─────────────────────────────────────────
// Sizes measured on one real brain (the founder's, 2026-12-01, over MCP):
// 357 memories, 16 notes holding 55,201 characters, 323 board rows. Tokens are
// estimated at 4 characters each; a memory line as an AI receives it runs about
// 150 characters, a board row about 100.
//   whole brain ≈ (357*150 + 55,201 + 323*100) / 4 ≈ 35,100
//   an ai on xyra pays three things:
//     tools  — the connector's tool definitions + instructions, sent with every
//              chat whether or not it reads anything (api/mcp.ts: ~8,500 chars
//              of descriptions + ~2,200 of instructions + schema) ≈ 3,500
//     index  — "/" for this brain, ~8,200 chars; it keeps 30 memories however
//              big the brain gets ≈ 2,000
//     shelf  — one shelf (fitness, 18 memories + its page) ≈ 800
// Change these only from a new measurement.
const BRAIN = { memories: 357, notes: 16, rows: 323 };
const WHOLE_TOKENS = 35000;
const READ = [
  { key: "tools", label: "xyra's tools", tokens: 3500 },
  { key: "index", label: "/", tokens: 2000 },
  { key: "shelf", label: "/health/fitness.md", tokens: 800 },
] as const;
const STACK = 8;
const PICK = 3; // the shelf the ai opens
export const ACCENT = "#2b4cf0";
const CELL = 2;

/** The stack's measurements in cells, shared by the drawing and the hover. */
function geom(cols: number, rows: number) {
  const t = rows * 0.035, step = t + rows * 0.022;
  const b = Math.min(rows * 0.2, cols * 0.18), a = b * 2;
  return { t, step, b, a, y0: rows - t - b - 1 };
}

/**
 * An isometric stack of `n` sheets, shaded per face: a light top with a crisp
 * rim, a mid left edge, a dark right edge. A fractional `n` drops the newest
 * sheet in from above. `offs` raises sheets (in steps, for the hover riffle);
 * `only` draws just that sheet, lifted up and out by `lift` (0..1); `skip`
 * leaves one out.
 */
const sheetField = (o: { n: number; offs?: number[]; only?: number; lift?: number; skip?: number }) =>
  (u: number, v: number, cols: number, rows: number) => {
    const { n, offs, only = -1, lift = 0, skip = -1 } = o;
    const x = u * cols, y = v * rows;
    const { t, step, b, a, y0 } = geom(cols, rows);
    const top = Math.ceil(n) - 1;
    for (let k = top; k >= 0; k--) {
      if ((only >= 0 && k !== only) || k === skip) continue;
      const up = k === only ? lift : 0;
      const cx = cols / 2 + up * cols * 0.12;
      const d = Math.abs(x - cx) / a;
      if (d > 1) continue;
      const half = b * (1 - d);
      const drop = k === top && only < 0 ? (1 - (n - k)) * step * 4 : 0;
      const yk = y0 - k * step - drop - (offs?.[k] ?? 0) * step - up * rows * 0.34;
      const dy = Math.abs(y - yk);
      if (dy <= half) {
        const rim = half - dy < 1.1 || (1 - d) * a < 1.6;
        return rim ? 0.97 : 0.08 + 0.1 * ((y - yk + half) / (2 * half + 0.001));
      }
      if (y > yk + half && y <= yk + half + t) return x < cx ? 0.5 : 0.85;
    }
    return 0;
  };

/** Milliseconds since `on`, ticking until `end`; jumps to `end` when motion is reduced. */
export function useClock(on: boolean, end: number): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!on) return;
    if (still()) { setT(end); return; }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(end, now - start);
      setT(k);
      if (k < end) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, end]);
  return t;
}

/** 0 → 1 between two moments on a clock, eased out. */
export const seg = (t: number, from: number, to: number) => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return 1 - Math.pow(1 - k, 3);
};

/**
 * Hovering the stack riffles it open at the sheet under the pointer: the sheets
 * above it rise, the one under the pointer lifts a little, and a spring with a
 * touch of overshoot makes them settle with a jiggle.
 */
function useRiffle(count: number) {
  const [offs, setOffs] = useState<number[]>(() => Array(count).fill(0));
  const pos = useRef<number[]>(Array(count).fill(0));
  const vel = useRef<number[]>(Array(count).fill(0));
  const hover = useRef(-1);
  const raf = useRef(0);

  const run = () => {
    if (raf.current) return;
    const tick = () => {
      let moving = false;
      for (let k = 0; k < count; k++) {
        const h = hover.current;
        const goal = h < 0 ? 0 : k > h ? 1.7 : k === h ? 0.8 : 0;
        vel.current[k] = vel.current[k] * 0.74 + (goal - pos.current[k]) * 0.16;
        pos.current[k] += vel.current[k];
        if (Math.abs(vel.current[k]) > 0.002 || Math.abs(goal - pos.current[k]) > 0.002) moving = true;
        else pos.current[k] = goal;
      }
      setOffs([...pos.current]);
      raf.current = moving ? requestAnimationFrame(tick) : 0;
    };
    raf.current = requestAnimationFrame(tick);
  };

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (still()) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cols = Math.floor(r.width / CELL), rows = Math.floor(r.height / CELL);
    const x = (e.clientX - r.left) / CELL, y = (e.clientY - r.top) / CELL;
    const { step, a, y0 } = geom(cols, rows);
    const k = Math.abs(x - cols / 2) > a ? -1 : Math.min(count - 1, Math.max(0, Math.round((y0 - y) / step)));
    if (k !== hover.current) { hover.current = k; run(); }
  };
  const onPointerLeave = () => { hover.current = -1; run(); };

  return { offs, bind: { onPointerMove, onPointerLeave } };
}

export function Big({ n, unit, small }: { n: string | number; unit: string; small?: boolean }) {
  // tabular digits keep a ticking count from jittering; commas and the decimal point stay proportional
  const parts = String(n).split(/([,.])/);
  return (
    <div className="flex items-baseline gap-2.5">
      <span className={`font-medium leading-[0.9] tracking-[-0.045em] text-[#141414] tabular-nums ${small ? "text-[44px] lg:text-[52px]" : "text-[56px] sm:text-[64px] lg:text-[80px]"}`}>
        {parts.map((d, i) =>
          d === "," || d === "."
            ? <span key={i} style={{ fontVariantNumeric: "proportional-nums", marginLeft: "-0.04em" }}>{d}</span>
            : <span key={i}>{d}</span>,
        )}
      </span>
      <span className={`font-medium tracking-[-0.02em] text-[#8e8c88] ${small ? "text-[20px] lg:text-[22px]" : "text-[24px] sm:text-[26px] lg:text-[32px]"}`}>{unit}</span>
    </div>
  );
}

export function Legend({ color, live, children }: { color?: string; live?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 text-[15px] text-[#141414]">
      {live ? (
        // the same black ring, lit green inside
        <span className="h-3 w-3 rounded-full border-[2.5px] border-[#141414] bg-[#22c55e]" />
      ) : (
        <span className="h-3 w-3 rounded-full border-[2.5px]" style={{ borderColor: color }} />
      )}
      {children}
    </div>
  );
}

const ART = "relative h-[170px] w-full max-w-[270px] self-center sm:h-[190px]";
export const CARD = "rounded-[18px] border border-black/[0.07] bg-[#f6f5f2] px-3.5 py-2.5 text-[14px] leading-snug text-[#6b6a68]";
export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

// the whole brain lands sheet by sheet, the count climbing with it
function WholeSide({ on }: { on: boolean }) {
  const t = useClock(on, 3000);
  const { offs, bind } = useRiffle(STACK);
  const p = seg(t, 300, 3000);
  const n = STACK * p;
  const field = useMemo(() => sheetField({ n, offs }), [n, offs]);
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color="#9a9893">loading a heavy user&rsquo;s whole brain</Legend>
      <Big small n={fmt(WHOLE_TOKENS * p)} unit="tokens" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">everything, into every chat. and it grows every week.</p>
      <div className={ART} {...bind}>
        <Dither field={field} frame={`${n}|${offs.join()}`} cell={CELL} color="#8e8c88" label="every shelf of the brain, stacked into one prompt" />
      </div>
      <div className={CARD}>
        {BRAIN.memories} memories · {BRAIN.notes} notes · {BRAIN.rows} board rows, every time
      </div>
    </div>
  );
}

// the same brain stacks up beside the whole one, sheet for sheet, at the same
// pace. Once both are full, the rest of it fades back and one shelf in the
// middle turns blue and slides out: that one shelf is all the ai reads.
const T_STACK = [300, 3000], T_MARK = [3300, 3900], T_PULL = [3900, 5100];

/** #rrggbb between two colours. */
const mix = (from: string, to: string, k: number) => {
  const c = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(c(from, i) + (c(to, i) - c(from, i)) * k).toString(16).padStart(2, "0")).join("");
};

function ReadSide({ on }: { on: boolean }) {
  const t = useClock(on, T_PULL[1]);
  const { offs, bind } = useRiffle(STACK);
  const p = seg(t, T_STACK[0], T_STACK[1]);
  const mark = seg(t, T_MARK[0], T_MARK[1]);
  const lift = seg(t, T_PULL[0], T_PULL[1]);
  const marked = t >= T_MARK[0];
  const tokens = READ.reduce((s, r) => s + r.tokens, 0) * lift;
  // the chips light through the pull, the way the read happens: tools, index, shelf
  const stage = lift <= 0 ? -1 : Math.min(2, Math.floor(lift * 3.2));
  const rest = mix("#8e8c88", "#d9d7d2", mark);

  const stack = useMemo(() => sheetField({ n: STACK * p, offs, skip: marked ? PICK : -1 }), [p, offs, marked]);
  const shelf = useMemo(() => sheetField({ n: STACK, offs: lift > 0 ? undefined : offs, only: PICK, lift }), [lift, offs]);
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color={ACCENT}>an ai reading xyra</Legend>
      <Big small n={fmt(tokens)} unit="tokens" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">the same brain. it reads a short index and pulls out only the shelf it needs.</p>
      <div className={ART} {...bind}>
        <div className="absolute inset-0"><Dither field={stack} frame={`${p}|${marked}|${offs.join()}|${rest}`} cell={CELL} color={rest} /></div>
        {marked && (
          <div className="absolute inset-0" style={{ opacity: mark }}>
            <Dither field={shelf} frame={`${lift}|${offs.join()}`} cell={CELL} color={ACCENT} label="the one shelf an ai reads, pulled out of the brain" />
          </div>
        )}
      </div>
      <div className={`${CARD} flex flex-wrap items-center gap-x-2 gap-y-1`}>
        {READ.map((r, i) => (
          <span key={r.key} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="text-[#c4c2bd]">+</span>}
            <span className="transition-colors duration-300" style={{ color: i > stage ? "#b5b3ae" : i === 2 ? ACCENT : "#141414" }}>
              {r.label}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

// The quick benchmarks under the two stacks. A null value is still being
// measured and shows as pending; never fill one without a measurement.
//   cost   — same model, same price per input token, so the saving is the
//            token saving: 1 − 6,300 / 35,000
//   recall — shown as 0.18 sec (never rounded down): median
//            /api/mcp function duration in production: 178 ms (p90 863)
//            over 38 live requests, 2026-12-01 19:28–19:58 UTC, via
//            `vercel metrics vercel.function_invocation.function_duration_ms
//            -p xyra-app -e production --since 29m --aggregation p50
//            -q 'route:"/api/mcp"'`. Hobby keeps only 30 minutes, so re-sample
//            a few windows before quoting it anywhere else.
//   import — median memories per "send everything" import: 13 across 44
//            real imports (2026-12-01, xyrav2-org scripts/sql/site-benchmarks.sql).
//            Seconds can't be measured: one call saves the whole batch at once,
//            and the wait is the AI writing its list before it calls xyra.
// Across 77 brains (same query): median 6 memories / ~414 tokens, p90 ~9,015;
// only 9 are bigger than one xyra read (~6,300), so the token + cost claims
// are labelled as a heavy user's brain, never as typical.
const STATS: { key: string; legend: string; value: number | null; decimals?: number; unit: string; caption: string }[] = [
  { key: "cost", legend: "lower cost", value: Math.round((1 - READ.reduce((s, r) => s + r.tokens, 0) / WHOLE_TOKENS) * 100), unit: "%", caption: "less input per chat, on a heavy user\u2019s brain." },
  { key: "recall", legend: "recall", value: 0.18, decimals: 2, unit: "sec", caption: "median for xyra to answer an ai, on live requests." },
  { key: "import", legend: "import", value: 13, unit: "memories", caption: "filed from one line, median across real imports." },
];

function Stat({ stat, on }: { stat: (typeof STATS)[number]; on: boolean }) {
  const t = useClock(on, 1600);
  const k = seg(t, 200, 1600);
  return (
    <div className="flex flex-col gap-3 p-6 sm:p-8">
      <Legend live>{stat.legend}</Legend>
      {stat.value === null
        ? <Big small n="…" unit={stat.unit} />
        : <Big small n={stat.decimals ? (stat.value * k).toFixed(stat.decimals) : fmt(stat.value * k)} unit={stat.unit} />}
      <p className="max-w-[16rem] text-[14px] leading-relaxed text-[#6b6a68]">{stat.value === null ? "measuring. " : ""}{stat.caption}</p>
    </div>
  );
}

// ── the section ──────────────────────────────────────────────────────────────

export default function HowItWorks() {
  const sectionRef = useSectionView<HTMLElement>("how");
  const stageRef = useRef<HTMLDivElement>(null);
  const proofRef = useRef<HTMLDivElement>(null);
  const stageSeen = useInView(stageRef, { margin: "-15% 0px -15% 0px" });
  const proofSeen = useInView(proofRef, { once: true, margin: "-80px" });
  const [active, setActive] = useState(0);
  const [round, setRound] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => setReduced(still()), []);

  // play through the steps while the stage is on screen
  useEffect(() => {
    if (!stageSeen || reduced) return;
    const t = window.setTimeout(() => {
      setActive((i) => (i + 1) % STEPS.length);
      setRound((r) => r + 1);
    }, STEPS[active].ms);
    return () => window.clearTimeout(t);
  }, [active, round, stageSeen, reduced]);

  const pick = (i: number) => {
    setActive(i);
    setRound((r) => r + 1);
    track("how_step", { step: STEPS[i].id });
  };

  const step = STEPS[active];
  const Scene = SCENES[step.id];

  return (
    <section id="how" ref={sectionRef} className={`${SANS} scroll-mt-16 px-6 py-24 sm:px-12 md:py-32 lg:px-20`}>
      <div className="mx-auto max-w-6xl">
        {/* why it's better, first */}
        <div ref={proofRef} className="overflow-hidden rounded-[28px] border border-black/[0.08] bg-white md:mt-24">
          <h2 className="max-w-3xl px-7 pt-8 text-[28px] font-medium leading-[1.1] tracking-[-0.025em] text-[#141414] sm:px-10 sm:pt-10 sm:text-[38px]" style={{ textWrap: "balance" }}>
            your ai reads one shelf, not your whole life.
          </h2>
          <div className="mt-6 grid border-t border-black/[0.07] md:grid-cols-2">
            <div className="border-b border-black/[0.07] md:border-b-0 md:border-r"><WholeSide on={proofSeen} /></div>
            <ReadSide on={proofSeen} />
          </div>
          <div className="grid border-t border-black/[0.07] sm:grid-cols-3">
            {STATS.map((st, i) => (
              <div key={st.key} className={`border-black/[0.07] ${i > 0 ? "border-t sm:border-l sm:border-t-0" : ""}`}>
                <Stat stat={st} on={proofSeen} />
              </div>
            ))}
          </div>
          <p className="border-t border-black/[0.07] px-7 py-4 text-[13px] text-[#8e8c88] sm:px-10">based on internal evaluations. token counts are estimates.</p>
        </div>

        <h2 className="mt-20 max-w-3xl text-[38px] font-medium md:mt-28 leading-[1.02] tracking-[-0.035em] text-[#141414] sm:text-[56px] lg:text-[68px]" style={{ textWrap: "balance" }}>
          say it once. <br />every ai knows you.
        </h2>
        <p className="mt-5 max-w-xl text-[18px] leading-relaxed text-[#6b6a68] sm:text-[20px]">
          connect the ai you already use, say one line to it, and your brain fills. then every other ai reads the same brain.
        </p>

        {/* steps + live stage */}
        <div className="mt-12 grid gap-8 md:mt-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <ol className="order-2 flex flex-col lg:order-1">
            {STEPS.map((s, i) => {
              const on = i === active;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => pick(i)}
                    aria-current={on ? "step" : undefined}
                    className="group relative w-full py-5 pl-7 text-left"
                  >
                    <span className="absolute left-0 top-0 h-full w-[2px] bg-black/[0.08]" />
                    {on && (
                      <span
                        key={`${s.id}-${round}`}
                        className="absolute left-0 top-0 w-[2px] bg-[#141414]"
                        style={{ height: reduced ? "100%" : undefined, animation: reduced || !stageSeen ? undefined : `how-fill ${s.ms}ms linear forwards` }}
                      />
                    )}
                    <span className={`flex items-baseline gap-3 text-[22px] font-medium tracking-[-0.02em] transition-colors duration-300 sm:text-[24px] ${on ? "text-[#141414]" : "text-[#8e8c88] group-hover:text-[#141414]"}`}>
                      <span className="tabular-nums">{i + 1}</span>
                      {s.title}
                    </span>
                    <span
                      className={`grid transition-[grid-template-rows,opacity] duration-500 ${on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                    >
                      <span className="overflow-hidden">
                        <span className="block pt-2 pl-[26px] text-[16px] leading-relaxed text-[#6b6a68] sm:text-[17px]">{s.body}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div ref={stageRef} className="order-1 lg:order-2">
            <div className="relative h-[460px] overflow-hidden rounded-[28px] border border-black/[0.08] bg-white p-7 sm:h-[520px] sm:p-10" style={{ boxShadow: "0 1px 2px rgba(0,0,0,0.04), 0 24px 48px -24px rgba(0,0,0,0.12)" }}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${step.id}-${round}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.45, ease: EASE }}
                  className="h-full"
                >
                  <Scene />
                </motion.div>
              </AnimatePresence>
              <span className="absolute bottom-4 right-6 text-[13px] text-[#8e8c88]">example brain</span>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
          <StartButton
            from="how"
            location="how_it_works"
            className="inline-flex items-center rounded-full bg-[#141414] px-7 py-3.5 text-[16px] font-medium text-white transition-colors hover:bg-black/80"
          />
          <span className="text-[15px] text-[#6b6a68]">free for your first 100 memories. no card.</span>
        </div>
      </div>

      <style>{`@keyframes how-fill { from { height: 0% } to { height: 100% } }`}</style>
    </section>
  );
}
