"use client";

// ─── HeroBrain ───────────────────────────────────────────────────────────────
// The hero's picture: five apps around the edge, each a little cloud of what it
// knows about you. One after another their specks fly into the brain in the
// middle and new shelves grow where they land. Tap an app, a folder or a shelf
// to see what's in it; drag sideways to turn it.
//
// The look is the app's brain card (xyrav2 api/_lib/brainCard.ts): an ink
// nucleus, paper globes drawn as wireframes, thin spokes, one calm turn. Drawn
// by hand on a 2D canvas on purpose: no three.js, so it's light on a phone.
// The apps and folders are real buttons placed over the canvas, so they work
// with a keyboard and a screen reader. It only runs while it's on screen, and
// with reduced motion it opens finished and holds still.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { track } from "@/lib/analytics";
import { AgentMark } from "./agentMarks";
import { FOLDERS, SOURCES, TOTAL, sourceOf, type Folder, type Shelf, type SourceKey } from "./heroBrainData";

type Sel = { kind: "source"; key: SourceKey } | { kind: "folder"; key: string } | { kind: "shelf"; folder: string; id: string } | null;

const INK = "20,20,20";
const PAPER = "251,250,248";
const TAU = Math.PI * 2;
const DIST = 30;
const ORBIT = 6;
const FAN = 2.7;
const SPIN = TAU / 60;
// The build, in seconds: first app, gap between apps, how long one app sends, one speck's flight.
const FIRST = 0.5;
const EACH = 1.5;
const SPREAD = 1.5;
const FLIGHT = 1.25;

// Where each app sits, as a share of the stage: x, y on a phone, then x, y wider (640px up, as in globals.css).
const SPOTS: Record<SourceKey, [number, number, number, number]> = {
  chatgpt: [0.13, 0.1, 0.1, 0.13],
  claude: [0.5, 0.07, 0.5, 0.07],
  gemini: [0.87, 0.1, 0.9, 0.13],
  wispr: [0.15, 0.88, 0.11, 0.86],
  health: [0.85, 0.88, 0.89, 0.86],
};

type Vec = [number, number, number];
type FolderNode = { f: Folder; a: number; at: Vec; r: number; pulse: number; shelves: ShelfNode[]; x: number; y: number; z: number; pr: number };
type ShelfNode = { shelf: Shelf; folder: FolderNode; at: Vec; r: number; got: number; grow: number; leaves: Vec[]; x: number; y: number; z: number; pr: number };
type Speck = { node: ShelfNode; from: SourceKey; t0: number; bend: number; done: boolean };

/** Specks each shelf takes to fill. */
const FULL = 3;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const out = (p: number) => 1 - Math.pow(1 - p, 3);
const inOut = (p: number) => 0.5 - Math.cos(Math.PI * p) / 2;

function rings(lat: number, lon: number, seg: number): Vec[][] {
  const turn = (at: (t: number) => Vec) => Array.from({ length: seg + 1 }, (_, j) => at((j / seg) * TAU));
  const all: Vec[][] = [];
  for (let i = 1; i < lat; i++) {
    const p = (i / lat) * Math.PI;
    all.push(turn((t) => [Math.sin(p) * Math.cos(t), Math.cos(p), Math.sin(p) * Math.sin(t)]));
  }
  for (let i = 0; i < lon; i++) {
    const a = (i / lon) * Math.PI;
    all.push(turn((t) => [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)]));
  }
  return all;
}

function buildWorld() {
  const folders = FOLDERS.map((f, i) => {
    const a = (i / FOLDERS.length) * TAU + 0.3;
    const ox = Math.cos(a);
    const oz = Math.sin(a);
    const node: FolderNode = { f, a, at: [ox * ORBIT, 0, oz * ORBIT], r: 0.95, pulse: -9, shelves: [], x: 0, y: 0, z: 0, pr: 0 };
    // shelves fan out past their folder, tipped so they don't sit in one line
    node.shelves = f.shelves.map((shelf, j) => {
      const t = (j / f.shelves.length) * TAU + i * 0.9 + 0.5;
      const c = Math.cos(t) * FAN;
      const s = Math.sin(t) * FAN;
      const at: Vec = [node.at[0] + ox * 2 - oz * c + ox * 0.6 * s, 0.85 * s, node.at[2] + oz * 2 + ox * c + oz * 0.6 * s];
      // one small leaf per memory, spread evenly around the shelf
      const leaves = Array.from({ length: shelf.n }, (_, m): Vec => {
        const h = 1 - (2 * (m + 0.5)) / shelf.n, w = Math.sqrt(1 - h * h), t2 = m * 2.4 + j, far = 0.95 + 0.25 * ((m * 5) % 3);
        return [w * Math.cos(t2) * far, h * far, w * Math.sin(t2) * far];
      });
      return { shelf, folder: node, at, leaves, r: 0.3 + 0.2 * Math.sqrt(shelf.n / 14), got: 0, grow: 0, x: 0, y: 0, z: 0, pr: 0 };
    });
    return node;
  });
  const shelves = folders.flatMap((f) => f.shelves);
  const specks: Speck[] = SOURCES.flatMap((src, i) => {
    const mine = shelves.filter((s) => s.shelf.from === src.key);
    const list = Array.from({ length: FULL }, () => mine).flat();
    return list.map((node, j) => ({ node, from: src.key, t0: FIRST + i * EACH + (j / list.length) * SPREAD, bend: ((j * 37) % 11) / 11 - 0.5, done: false }));
  });
  return { folders, shelves, specks };
}

function Mark({ k, size }: { k: SourceKey; size: number }) {
  if (k === "chatgpt" || k === "claude" || k === "gemini") return <AgentMark name={k} size={size} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/assets/connectors/${k === "wispr" ? "wispr" : "apple-health"}.png`} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: "contain" }} draggable={false} />
  );
}

export default function HeroBrain() {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const folderEls = useRef<Record<string, HTMLButtonElement | null>>({});
  const [sel, setSel] = useState<Sel>(null);
  const selRef = useRef<Sel>(null);
  selRef.current = sel;
  const sendAgain = useRef<(k: SourceKey) => void>(() => {});

  const pick = useCallback((s: Sel) => {
    setSel(s);
    if (!s) return;
    if (s.kind === "source") sendAgain.current(s.key);
    track("cta_click", { cta_location: "hero_brain", button_label: s.kind === "shelf" ? `shelf ${s.id}` : `${s.kind} ${s.key}` });
  }, []);

  useEffect(() => {
    const box = stage.current;
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!box || !cv || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { folders, shelves, specks } = buildWorld();
    const extra: Speck[] = []; // after the build: the odd speck now and then, and a tapped app's
    const GLOBE = rings(6, 5, 36);
    const MOON = rings(4, 3, 20);
    const serif = getComputedStyle(box).getPropertyValue("--font-playfair").trim() || "Georgia, serif";
    let W = 0, H = 0, K = 1, CX = 0, CY = 0, small = false;
    let SP = 0, CP = 1, zoom = 1, panY = 0;
    let theta = 0.55, vel = 0, clock = 0, last = 0, raf = 0, nextSpeck = 0, onScreen = false;
    let drag: { x: number; moved: number } | null = null;
    if (still) {
      clock = 999;
      shelves.forEach((s) => { s.got = FULL; s.grow = 1; });
      specks.forEach((s) => { s.done = true; });
    }

    const spot = (k: SourceKey) => {
      const s = SPOTS[k];
      return small ? [s[0] * W, s[1] * H] : [s[2] * W, s[3] * H];
    };

    const fit = () => {
      W = box.clientWidth;
      H = box.clientHeight;
      small = !window.matchMedia("(min-width: 640px)").matches;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // the app looks down at 27°; a tall phone looks from higher up, so the brain fills it
      const phi = small ? 0.86 : 0.62;
      SP = Math.sin(phi);
      CP = Math.cos(phi);
      K = Math.min(W / (small ? 22 : 24), H / (small ? 21 : 18.5));
    };

    const project = (v: Vec) => {
      const c = Math.cos(theta), s = Math.sin(theta);
      const xr = v[0] * c - v[2] * s, zr = v[0] * s + v[2] * c;
      const vy = v[1] * CP - zr * SP, z = v[1] * SP + zr * CP, k = DIST / (DIST - z);
      return { x: CX + xr * k * K * zoom, y: CY - vy * k * K * zoom, k: k * zoom, z };
    };

    const ring = (x: number, y: number, r: number, color: string, width = 1) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
    };
    const dot = (x: number, y: number, r: number, color: string) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = color; ctx.fill();
    };
    const line = (x1: number, y1: number, x2: number, y2: number, a: number) => {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${INK},${a})`; ctx.stroke();
    };

    // a paper globe with its wireframe (front half only), turning with the brain
    const globe = (x: number, y: number, r: number, pts: Vec[][], a: number, tint?: string) => {
      dot(x, y, r, `rgb(${PAPER})`);
      ring(x, y, r, `rgba(${INK},${a})`);
      if (r > 4) {
        const c = Math.cos(theta), s = Math.sin(theta);
        ctx.beginPath();
        for (const loop of pts) {
          let on = false;
          for (const u of loop) {
            const xr = u[0] * c - u[2] * s, zr = u[0] * s + u[2] * c;
            if (u[1] * SP + zr * CP <= 0) { on = false; continue; }
            const sx = x + xr * r, sy = y - (u[1] * CP - zr * SP) * r;
            if (on) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
            on = true;
          }
        }
        ctx.lineWidth = 0.6; ctx.strokeStyle = `rgba(${INK},${a * 0.5})`; ctx.stroke();
      }
      if (tint) {
        ctx.globalAlpha = Math.min(1, a * 1.4);
        dot(x, y, Math.max(1.8, r * 0.36), tint);
        ctx.globalAlpha = 1;
      }
    };

    const fog = (z: number) => 0.32 + 0.68 * clamp((z + 8) / 15);

    const draw = (dt: number) => {
      const cur = selRef.current;
      const focus = cur?.kind === "folder" ? cur.key : cur?.kind === "shelf" ? cur.folder : null;
      const lit = (s: ShelfNode) => !cur || (cur.kind === "source" ? s.shelf.from === cur.key : s.folder.f.key === focus);
      clock += dt;

      // turn: to the picked folder, with your finger, or on its own
      if (focus) {
        const f = folders.find((x) => x.f.key === focus)!;
        let d = (Math.PI / 2 - f.a - theta) % TAU;
        if (d > Math.PI) d -= TAU;
        if (d < -Math.PI) d += TAU;
        theta += still ? d : d * Math.min(1, dt * 3.5);
      } else if (!drag) {
        vel *= Math.pow(0.04, dt);
        theta += vel * dt + (still || cur ? 0 : SPIN * dt);
      }
      // and lean in on a picked folder, so a thumb can reach its shelves
      const ease = still ? 1 : Math.min(1, dt * 4);
      zoom += ((focus ? (small ? 1.5 : 1.3) : 1) - zoom) * ease;
      panY += ((focus ? -(small ? 4 : 2.2) * K : 0) - panY) * ease;
      CX = W / 2;
      CY = H * 0.5 + panY;

      // the specks: land them, and let the shelf they reached grow
      const flying: [Speck, number][] = [];
      for (const s of specks) {
        if (s.done) continue;
        const q = (clock - s.t0) / FLIGHT;
        if (q >= 1) { s.done = true; s.node.got++; s.node.folder.pulse = clock; } else if (q > 0) flying.push([s, q]);
      }
      for (let i = extra.length - 1; i >= 0; i--) {
        const q = (clock - extra[i].t0) / FLIGHT;
        if (q >= 1) { extra[i].node.folder.pulse = clock; extra.splice(i, 1); } else if (q > 0) flying.push([extra[i], q]);
      }
      if (!still && !cur && clock > FIRST + SOURCES.length * EACH + 2 && clock > nextSpeck) {
        nextSpeck = clock + 0.9;
        const node = shelves[Math.floor(Math.random() * shelves.length)];
        extra.push({ node, from: node.shelf.from, t0: clock, bend: Math.random() - 0.5, done: false });
      }
      let have = 0;
      for (const s of shelves) {
        s.grow += (s.got / FULL - s.grow) * (still ? 1 : Math.min(1, dt * 4));
        have += Math.round((s.got / FULL) * s.shelf.n);
      }
      if (count.current) count.current.textContent = String(have);

      // where everything is; a shelf slides out of its folder as it grows
      const core = project([0, 0, 0]);
      for (const f of folders) {
        const p = project(f.at);
        f.x = p.x; f.y = p.y; f.z = p.z; f.pr = f.r * p.k * K;
        for (const s of f.shelves) {
          const g = out(clamp(s.grow * 1.15));
          const q = project([f.at[0] + (s.at[0] - f.at[0]) * g, s.at[1] * g, f.at[2] + (s.at[2] - f.at[2]) * g]);
          s.x = q.x; s.y = q.y; s.z = q.z; s.pr = s.r * q.k * K * (0.35 + 0.65 * g);
        }
      }

      // far to near, so what's in front covers what's behind
      ctx.clearRect(0, 0, W, H);
      const items: [number, () => void][] = [[core.z, () => {
        dot(core.x, core.y, 1.5 * core.k * K * (still ? 1 : 1 + 0.015 * Math.sin(clock)), `rgb(${INK})`);
        ctx.font = `600 ${small ? 13 : 16}px ${serif}`; ctx.textAlign = "center"; ctx.fillStyle = "#fff";
        ctx.fillText("you", core.x, core.y + 5);
      }]];
      for (const f of folders) {
        const a = fog(f.z) * (f.shelves.some(lit) ? 1 : 0.25);
        items.push([Math.min(f.z, core.z) - 0.02, () => line(core.x, core.y, f.x, f.y, 0.28 * a)]);
        items.push([f.z, () => {
          const p = (clock - f.pulse) / 1.1;
          if (!still && p > 0 && p < 1) ring(f.x, f.y, f.pr * (1 + 0.9 * out(p)), `rgba(${INK},${0.35 * (1 - p) * a})`);
          globe(f.x, f.y, f.pr, GLOBE, 0.8 * a);
        }]);
        for (const s of f.shelves) {
          if (s.grow < 0.03) continue;
          const b = fog(s.z) * (lit(s) ? 1 : 0.18) * clamp(s.grow * 2);
          const tint = sourceOf(s.shelf.from).tint;
          items.push([Math.min(s.z, f.z) - 0.01, () => line(f.x, f.y, s.x, s.y, 0.24 * b)]);
          items.push([s.z - 0.005, () => {
            const c = Math.cos(theta), n = Math.sin(theta), u = s.pr / s.r, shown = Math.round(s.leaves.length * clamp(s.grow));
            ctx.beginPath();
            for (let m = 0; m < shown; m++) {
              const v = s.leaves[m], zr = v[0] * n + v[2] * c;
              const lx = s.x + (v[0] * c - v[2] * n) * u, ly = s.y - (v[1] * CP - zr * SP) * u;
              ctx.moveTo(s.x, s.y); ctx.lineTo(lx, ly);
            }
            ctx.lineWidth = 0.6; ctx.strokeStyle = `rgba(${INK},${0.2 * b})`; ctx.stroke();
            ctx.globalAlpha = 0.75 * b;
            for (let m = 0; m < shown; m++) {
              const v = s.leaves[m], zr = v[0] * n + v[2] * c;
              dot(s.x + (v[0] * c - v[2] * n) * u, s.y - (v[1] * CP - zr * SP) * u, Math.max(1, 0.085 * u), tint);
            }
            ctx.globalAlpha = 1;
          }]);
          items.push([s.z, () => {
            if (cur?.kind === "shelf" && cur.id === s.shelf.id) ring(s.x, s.y, s.pr + 5, tint, 1.5);
            globe(s.x, s.y, s.pr, MOON, 0.75 * b, tint);
          }]);
        }
      }
      items.sort((a, b) => a[0] - b[0]).forEach((i) => i[1]());

      // each app's own little cloud; it thins out as it sends
      for (const src of SOURCES) {
        const [sx, sy] = spot(src.key);
        const all = specks.filter((s) => s.from === src.key);
        const left = all.filter((s) => clock < s.t0).length;
        const dots = 8 + Math.round((left / all.length) * 14);
        const R = small ? 27 : 38;
        const dim = cur?.kind === "source" && cur.key !== src.key ? 0.25 : 1;
        for (let i = 0; i < dots; i++) {
          const t = (i / dots) * TAU + (still ? 0 : clock * 0.35) * (i % 2 ? 1 : -0.8);
          const rr = R + 5 * Math.sin(i * 2.4);
          ctx.globalAlpha = (0.35 + 0.08 * ((i * 7) % 5)) * dim;
          dot(sx + Math.cos(t) * rr, sy + Math.sin(t) * rr * 0.86, i % 3 ? 1.5 : 2.2, src.tint);
        }
        ctx.globalAlpha = 1;
      }

      // the specks in the air: app → folder → its shelf
      for (const [s, q] of flying) {
        const [sx, sy] = spot(s.from);
        const f = s.node.folder;
        const dx = f.x - sx, dy = f.y - sy;
        const mx = sx + dx * 0.5 - dy * s.bend * 0.5, my = sy + dy * 0.5 + dx * s.bend * 0.5;
        const tint = sourceOf(s.from).tint;
        for (let k = 4; k >= 0; k--) {
          const e = clamp(q - k * 0.022);
          if (e <= 0) continue;
          let x: number, y: number;
          if (e < 0.8) {
            const p = inOut(e / 0.8), u = 1 - p;
            x = u * u * sx + 2 * u * p * mx + p * p * f.x;
            y = u * u * sy + 2 * u * p * my + p * p * f.y;
          } else {
            const p = (e - 0.8) / 0.2;
            x = f.x + (s.node.x - f.x) * p;
            y = f.y + (s.node.y - f.y) * p;
          }
          ctx.globalAlpha = k ? 0.4 * (1 - k / 5) : 0.95;
          dot(x, y, (k ? 1.7 : 2.7) * (small ? 0.85 : 1), tint);
        }
        ctx.globalAlpha = 1;
      }

      // names, nearest first, each only where nothing else is
      const cr = 1.5 * core.k * K;
      const taken: number[][] = [[core.x - cr, core.y - cr, core.x + cr, core.y + cr]];
      for (const s of shelves) if (s.grow > 0.3 && lit(s)) taken.push([s.x - s.pr, s.y - s.pr, s.x + s.pr, s.y + s.pr]);
      for (const src of SOURCES) {
        const [x, y] = spot(src.key);
        const r = small ? 34 : 48;
        taken.push([x - r, y - r, x + r, y + r + 14]);
      }
      const free = (b: number[]) => b[0] > 2 && b[2] < W - 2 && b[1] > 2 && b[3] < H - 2 && !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
      const first = (f: FolderNode) => (f.f.key === focus ? 99 : f.z);
      for (const f of [...folders].sort((a, b) => first(b) - first(a))) {
        const el = folderEls.current[f.f.key];
        if (!el) continue;
        const gap = small ? 3 : 5;
        const w = f.f.label.length * (small ? 7.2 : 8.5) + 6;
        const at = (top: number) => [f.x - w / 2, top, f.x + w / 2, top + 18];
        const below = f.y + f.pr + gap, above = f.y - f.pr - gap - 18;
        // under the globe, or over it when a shelf is in the way; the open folder is always named
        const over = !free(at(below)) && free(at(above));
        const ok = over || f.f.key === focus || free(at(below));
        if (ok) taken.push(at(over ? above : below));
        taken.push([f.x - f.pr * 0.8, f.y - f.pr * 0.8, f.x + f.pr * 0.8, f.y + f.pr * 0.8]);
        // the button covers the globe and its name, so either can be tapped
        el.style.transform = `translate(${f.x.toFixed(1)}px,${(over ? above : f.y - f.pr).toFixed(1)}px) translateX(-50%)`;
        el.style.paddingTop = over ? "0" : `${Math.round(f.pr * 2 + gap)}px`;
        el.style.paddingBottom = over ? `${Math.round(f.pr * 2 + gap)}px` : "0";
        el.style.color = `rgba(${INK},${ok ? (f.shelves.some(lit) ? 0.3 + 0.7 * fog(f.z) : 0.25) : 0})`;
        el.style.zIndex = String(10 + Math.round(f.z));
      }
      ctx.font = `500 ${small ? 12 : 13}px ${serif}`;
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      for (const s of [...shelves].sort((a, b) => b.z - a.z)) {
        if (s.grow < 0.8 || !(cur ? lit(s) : !small && s.z > 1.5)) continue;
        const w = ctx.measureText(s.shelf.label).width + 8;
        const y = [s.y - s.pr - 6, s.y + s.pr + 15].find((v) => free([s.x - w / 2, v - 11, s.x + w / 2, v + 4]));
        if (y === undefined) continue;
        const b = [s.x - w / 2, y - 11, s.x + w / 2, y + 4];
        taken.push(b);
        ctx.lineWidth = 4; ctx.strokeStyle = `rgba(${PAPER},.92)`; ctx.strokeText(s.shelf.label, s.x, y);
        ctx.fillStyle = `rgba(${INK},${0.45 + 0.45 * fog(s.z)})`; ctx.fillText(s.shelf.label, s.x, y);
      }
    };

    const loop = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const run = () => {
      if (!onScreen || document.hidden) return stop();
      if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
    };
    const ro = new ResizeObserver(() => { fit(); draw(0); });
    ro.observe(box);
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; run(); });
    io.observe(box);
    document.addEventListener("visibilitychange", run);

    // tapping an app sends its memories again
    sendAgain.current = (k) => {
      if (still) return;
      shelves.filter((s) => s.shelf.from === k).forEach((node, i) => {
        for (let j = 0; j < 3; j++) extra.push({ node, from: k, t0: clock + i * 0.1 + j * 0.16, bend: (j - 1) * 0.45, done: false });
      });
    };

    const nodeAt = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const reach = e.pointerType === "mouse" ? 24 : 26;
      let best: ShelfNode | null = null, bd = Infinity;
      for (const s of shelves) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (s.grow > 0.5 && d < Math.max(s.pr + 6, reach) && d - s.z < bd) { bd = d - s.z; best = s; }
      }
      return best;
    };
    const down = (e: PointerEvent) => { drag = { x: e.clientX, moved: 0 }; vel = 0; cv.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!drag) { cv.style.cursor = nodeAt(e) ? "pointer" : "grab"; return; }
      const dx = e.clientX - drag.x;
      drag.x = e.clientX;
      drag.moved += Math.abs(dx);
      if (drag.moved <= 5) return;
      if (selRef.current && selRef.current.kind !== "source") setSel(null); // a picked folder holds the turn
      theta -= dx * 0.008;
      vel = -dx * 0.3;
    };
    const up = (e: PointerEvent) => {
      const tap = drag && drag.moved <= 5;
      drag = null;
      if (!tap) return;
      const s = nodeAt(e);
      pick(s ? { kind: "shelf", folder: s.folder.f.key, id: s.shelf.id } : null);
    };
    const cancel = () => { drag = null; };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", cancel);

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", run);
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", cancel);
    };
  }, [pick]);

  return (
    <div className="relative w-full select-none">
      <div ref={stage} className="relative h-[410px] w-full sm:h-[540px] lg:h-[calc(100vh-250px)] lg:max-h-[640px] lg:min-h-[460px]">
        <canvas ref={canvas} aria-hidden className="absolute inset-0 h-full w-full" style={{ touchAction: "pan-y" }} />

        {FOLDERS.map((f) => (
          <button
            key={f.key}
            type="button"
            ref={(el) => { folderEls.current[f.key] = el; }}
            onClick={() => pick({ kind: "folder", key: f.key })}
            className="absolute left-0 top-0 min-w-[44px] whitespace-nowrap font-[family-name:var(--font-playfair)] text-[14px] font-semibold leading-[18px] text-transparent [text-shadow:0_0_3px_#fbfaf8,0_0_3px_#fbfaf8,0_0_5px_#fbfaf8] sm:text-[16px]"
          >
            {f.label}
          </button>
        ))}

        {SOURCES.map((s) => {
          const [x, y, wx, wy] = SPOTS[s.key];
          const on = sel?.kind === "source" && sel.key === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => pick(on ? null : { kind: "source", key: s.key })}
              aria-pressed={on}
              className="hero-brain-app absolute z-20 -translate-x-1/2 -translate-y-1/2"
              style={{ "--x": `${x * 100}%`, "--y": `${y * 100}%`, "--wx": `${wx * 100}%`, "--wy": `${wy * 100}%` } as CSSProperties}
            >
              <span className={`flex h-11 w-11 items-center justify-center rounded-full border bg-white shadow-[0_4px_14px_rgba(0,0,0,0.08)] transition-colors sm:h-[54px] sm:w-[54px] ${on ? "border-black" : "border-black/10"}`}>
                <span className="sm:hidden"><Mark k={s.key} size={21} /></span>
                <span className="hidden sm:inline"><Mark k={s.key} size={27} /></span>
              </span>
              <span className="absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#fbfaf8]/90 px-1.5 text-[13px] leading-4 text-[#5f5e5b]">{s.label}</span>
            </button>
          );
        })}
      </div>

      <Panel sel={sel} onClose={() => pick(null)} count={count} />
    </div>
  );
}

/** What's inside whatever you tapped. Its room is always kept, so nothing jumps. */
function Panel({ sel, onClose, count }: { sel: Sel; onClose: () => void; count: RefObject<HTMLSpanElement> }) {
  const folder = sel?.kind === "folder" ? FOLDERS.find((f) => f.key === sel.key) : sel?.kind === "shelf" ? FOLDERS.find((f) => f.key === sel.folder) : undefined;
  const shelf = sel?.kind === "shelf" ? folder?.shelves.find((s) => s.id === sel.id) : undefined;
  const source = sel?.kind === "source" ? sourceOf(sel.key) : undefined;
  const shelves = shelf ? [shelf] : folder?.shelves ?? FOLDERS.flatMap((f) => f.shelves.filter((s) => s.from === source?.key));
  const rows = shelf ? shelf.lines.map((l) => ({ text: l, from: shelf.from })) : shelves.slice(0, 2).map((s) => ({ text: s.lines[0], from: s.from }));

  return (
    <div className="relative z-30 mx-auto mt-4 min-h-[126px] w-full max-w-[420px]" aria-live="polite">
      <p className={`text-center text-[15px] leading-snug text-[#5f5e5b] ${sel ? "hidden" : ""}`}>
        <span ref={count} className="tabular-nums text-[#141414]">{TOTAL}</span> memories, one brain.
        <span className="block">tap anything to look inside.</span>
        <span className="mt-1 block text-[13px] text-[#777572]">this one&apos;s an example.</span>
      </p>
      {sel && (
        <div className="rounded-2xl border border-black/10 bg-white pb-3.5 pl-4 pr-1 pt-1 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.18)]">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[16px] font-medium text-[#141414]">
              {(shelf ?? folder ?? source)?.label} <span className="font-normal text-[#777572]">{shelves.reduce((a, s) => a + s.n, 0)} memories</span>
            </p>
            <button type="button" onClick={onClose} aria-label="close" className="flex h-11 w-11 flex-none items-center justify-center text-[20px] text-[#5f5e5b] hover:text-black">×</button>
          </div>
          <ul className="space-y-1.5 pr-3">
            {rows.map((r) => (
              <li key={r.text} className="flex items-start gap-2 text-[14px] leading-snug text-[#33322f]">
                <span className="mt-[2px] flex-none"><Mark k={r.from} size={14} /></span>
                <span>{r.text}<span className="sr-only">, from {sourceOf(r.from).label}</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
