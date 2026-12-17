"use client";

// ─── HeroBrain ───────────────────────────────────────────────────────────────
// The whole hero is the brain. It opens as the black center alone; chatgpt,
// claude, gemini, wispr flow and apple health stream specks in, and every
// landing grows a node off the one it hit, until it's the app's own world.
// As memories land, a few float up from their nodes as one-liners. Tap a node
// to fly to it and open its file (HeroBrainFile). Drag to turn it.
//
// Looks like the app's brain (xyrav2 BrainGraph3D): same node kinds and layout
// (brainLayout.ts), solid ink center, paper globes with ink lat/long lines,
// faint spokes, fog. Two things are the hero's own: the world is stretched
// sideways to fill whatever screen it's on (the globes stay round), and the
// specks and labels are drawn on a flat canvas over the 3D one.
//
// Draws only while on screen. Reduced motion: opens finished, holds still.

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { track } from "@/lib/analytics";
import { isWebGLAvailable } from "@/lib/webgl";
import { AgentMark } from "./agentMarks";
import { layoutWorld, NODE_SIZE, type Vec } from "./brainLayout";
import { AREAS, SOURCES, memoriesIn, type File, type Memory, type SourceKey } from "./heroBrainData";
import HeroBrainFile from "./HeroBrainFile";

type Kind = "you" | "area" | "shelf" | "page";
type Node = {
  kind: Kind; id: string; label: string; parent: Node | null; from: SourceKey; memories: Memory[];
  home: Vec; size: number;
  born: number; pulse: number; pull: number; tint: THREE.Color;
  mesh: THREE.Mesh; edge: THREE.LineBasicMaterial | null;
  pos: THREE.Vector3; r: number; sx: number; sy: number; sr: number; depth: number;
};
/** A memory floating up from its node for a few seconds. */
type Bit = { node: Node; text: string; from: SourceKey; t0: number };
type Speck = { from: SourceKey; to: Node; /** the node it grows, when that isn't the one it hits */ about?: Node; t0: number; ms: number; bend: number; jx: number; jy: number; size: number };

const PAPER = 0xfbfaf8;
const INK = new THREE.Color(0x000000);
const TAU = Math.PI * 2;
const FOV = 45;
const FRONT = new THREE.Vector3(0.55, -0.75, 1.5);
const BIT_MS = 3600;
const FLIGHT = 1500; // ms a speck takes to arrive
const REST_INK: Record<Kind, number> = { you: 1, area: 1, shelf: 0.6, page: 0.5 };
const RANK: Record<Kind, number> = { you: 0, area: 1, shelf: 2, page: 3 };

// Where each logo sits, as a share of the hero: phone x, y, then wide x, y.
const SPOTS: Record<SourceKey, [number, number, number, number]> = {
  chatgpt: [0.11, 0.44, 0.07, 0.33],
  claude: [0.89, 0.44, 0.93, 0.33],
  gemini: [0.11, 0.93, 0.07, 0.88],
  health: [0.89, 0.93, 0.93, 0.88],
  wispr: [0.5, 0.955, 0.5, 0.94],
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const outBack = (x: number) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2);
const tintOf = Object.fromEntries(SOURCES.map((s) => [s.key, s.tint])) as Record<SourceKey, string>;

export function Mark({ k, size }: { k: SourceKey; size: number }) {
  if (k === "chatgpt" || k === "claude" || k === "gemini") return <AgentMark name={k} size={size} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/assets/connectors/${k === "wispr" ? "wispr" : "apple-health"}.png`} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: "contain" }} draggable={false} />
  );
}

export default function HeroBrain() {
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const flat = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ open: (id: string | null) => void; send: (k: SourceKey) => void; at: (id: string) => { x: number; y: number } | null }>({ open: () => {}, send: () => {}, at: () => null });
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null); // stays until the file has shrunk back into its node
  const nodeAt = useCallback((id: string) => api.current.at(id), []);

  useEffect(() => {
    const host = box.current, holder = world.current, cv = flat.current, ctx = cv?.getContext("2d");
    if (!host || !holder || !cv || !ctx || !isWebGLAvailable()) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phone = window.matchMedia("(max-width: 767px)").matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    holder.prepend(renderer.domElement);
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(PAPER, 0.02);
    scene.fog = fog;
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);

    // ── the nodes: the app's layout, one shared globe per kind ────────────
    const seg = phone ? 24 : 32;
    const ball = new THREE.SphereGeometry(1, seg, seg);
    const wire = new THREE.EdgesGeometry(ball);
    const inkMat = new THREE.MeshBasicMaterial({ color: INK });
    const paperMat = new THREE.MeshBasicMaterial({ color: PAPER });
    const nodes: Node[] = [];
    const grow = phone ? 1.3 : 1; // a thumb needs bigger globes
    const add = (kind: Kind, id: string, parent: Node | null, home: Vec, size: number, from: SourceKey, memories: Memory[]): Node => {
      const mesh = new THREE.Mesh(ball, kind === "you" ? inkMat : paperMat);
      mesh.visible = false;
      let edge: THREE.LineBasicMaterial | null = null;
      if (kind !== "you") {
        edge = new THREE.LineBasicMaterial({ color: INK.clone(), transparent: true, opacity: REST_INK[kind] });
        mesh.add(new THREE.LineSegments(wire, edge));
      }
      scene.add(mesh);
      const n: Node = { kind, id, label: id.split("/").pop()!, parent, from, memories, home, size: size * grow, born: Infinity, pulse: -1e9, pull: 0, tint: new THREE.Color(tintOf[from]), mesh, edge, pos: new THREE.Vector3(), r: 0, sx: 0, sy: 0, sr: 0, depth: 0 };
      nodes.push(n);
      return n;
    };
    // a shelf is as big as what it holds, its pages included
    const shelfSize = (f: File) => 0.27 + 0.028 * Math.min(9, memoriesIn(f).length);
    const placed = layoutWorld({ categories: AREAS.map((a) => ({ moons: (a.inside ?? []).map((s) => ({ size: shelfSize(s), pages: s.inside?.length ?? 0 })) })) });
    const you = add("you", "you", null, { x: 0, y: 0, z: 0 }, NODE_SIZE.nucleus, "chatgpt", []);
    AREAS.forEach((a, i) => {
      const spot = placed.categories[i];
      const area = add("area", a.label, you, spot.at, NODE_SIZE.category * 1.1, memoriesIn(a)[0][1], []);
      a.inside?.forEach((s, j) => {
        const shelf = add("shelf", `${area.id}/${s.label}`, area, spot.moons[j].at, shelfSize(s), memoriesIn(s)[0][1], s.memories ?? []);
        s.inside?.forEach((p, k) => add("page", `${shelf.id}/${p.label}`, shelf, spot.moons[j].pages[k], NODE_SIZE.sub, memoriesIn(p)[0][1], p.memories ?? []));
      });
    });
    const lineAt = new Float32Array(nodes.length * 6);
    const lineInk = new Float32Array(nodes.length * 8);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(lineAt, 3));
    lineGeo.setAttribute("color", new THREE.BufferAttribute(lineInk, 4));
    const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.frustumCulled = false;
    scene.add(lines);

    // ── the order it's built in: areas, then shelves, then pages, with the
    // five apps taking turns, so specks come from every side the whole time ──
    const specks: Speck[] = [];
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const swarm = (from: SourceKey, to: Node, at: number, n: number, about?: Node) => {
      for (let i = 0; i < n; i++) specks.push({ from, to, about, t0: at - FLIGHT + rand(-260, 0), ms: FLIGHT, bend: rand(-0.34, 0.34), jx: rand(-16, 16), jy: rand(-16, 16), size: rand(1.2, 2.8) });
    };
    const inTurns = (list: Node[]) => {
      const by = SOURCES.map((s) => list.filter((n) => n.from === s.key));
      const mixed: Node[] = [];
      while (by.some((b) => b.length)) by.forEach((b) => { const n = b.shift(); if (n) mixed.push(n); });
      return mixed;
    };
    let builtAt = 0;
    you.born = still ? -1e6 : -400;
    if (still) nodes.forEach((n) => { n.born = -1e6; });
    else {
      let t = 1500;
      for (const [kind, gap] of [["area", 260], ["shelf", 330], ["page", 260]] as [Kind, number][]) {
        for (const n of inTurns(nodes.filter((x) => x.kind === kind))) {
          n.born = t;
          swarm(n.from, n.parent!, t, 12, n);
          t += gap;
        }
        t += 350;
      }
      builtAt = t;
    }

    // ── size, stretch, where the middle is ────────────────────────────────
    let W = 1, H = 1, small = false, stretch = 1, pitch = 0.46, restDist = 21, panel = 0, opened = 0; // opened: 0 → 1 as a file comes in
    /** The world's middle: below the headline; left of an open file; above it on a phone. */
    const place = () => {
      const lift = small ? 0.165 - 0.39 * opened : 0.1;
      camera.setViewOffset(W, H, (panel / 2) * opened, -H * lift, W, H);
      camera.updateProjectionMatrix();
    };
    const fit = () => {
      W = host.clientWidth; H = host.clientHeight;
      if (!W || !H) return;
      small = W < 768;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      camera.aspect = W / H;
      panel = small ? 0 : Math.min(480, W * 0.42) + 32; // HeroBrainFile's width and its margin
      host.parentElement?.style.setProperty("--hero-room", String(1 - panel / W));
      place();
      pitch = small ? 0.62 : 0.37;
      restDist = small ? 31 : 22.5;
      const halfW = restDist * Math.tan((FOV * Math.PI) / 360) * camera.aspect;
      stretch = Math.max(small ? 0.74 : 0.85, Math.min(1.75, (halfW * 0.86) / 9.6));
    };

    // ── the frame ─────────────────────────────────────────────────────────
    let clock = 0, last = 0, raf = 0, seen = false, theta = 0.5, vel = 0, nextTrickle = 0;
    let beamFrom: Node | null = null;
    let current: Node | null = null, lit: SourceKey | null = null, litUntil = 0, hover: Node | null = null;
    let dist = 21.5;
    const target = new THREE.Vector3(), want = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    const family = getComputedStyle(host).fontFamily;
    const near = (n: Node, o: Node) => n === o || n.parent === o || o.parent === n || o.parent?.parent === n || (o.kind !== "area" && n.parent === o.parent) || n.parent?.parent === o;

    // A landing says what it brought: one memory, if there's clear room for it.
    const bits: Bit[] = [];
    const said: string[] = [];
    let nextBit = 0;
    const say = (s: Speck) => {
      if (still || current || clock < nextBit || bits.length >= (small ? 2 : 4)) return;
      const n = s.about ?? s.to;
      const fresh = n.memories.filter((m) => !said.includes(m[0]));
      if (!fresh.length || n.depth > dist + 3) return;
      const [text, from] = fresh[0];
      const wide = text.length * (small ? 6.6 : 7.4) + 34, tall = small ? 40 : 46;
      const x = Math.max(8 + wide / 2, Math.min(W - 8 - wide / 2, n.sx)), y = n.sy + n.sr + 20;
      if (n.sx < 20 || n.sx > W - 20 || y > H * 0.9 || bits.some((b) => Math.abs(b.node.sx - x) < wide * 1.2 && Math.abs(b.node.sy + b.node.sr + 20 - y) < tall)) return;
      if (SOURCES.some((k) => Math.abs((small ? SPOTS[k.key][0] : SPOTS[k.key][2]) * W - x) < wide / 2 + (small ? 34 : 44) && Math.abs((small ? SPOTS[k.key][1] : SPOTS[k.key][3]) * H - y) < (small ? 56 : 66))) return;
      bits.push({ node: n, text, from, t0: clock });
      said.push(text);
      if (said.length > 30) said.shift();
      nextBit = clock + (small ? 1000 : 650);
    };

    const draw = (dt: number) => {
      clock += dt * 1000;
      const now = clock;

      // turn to the open node, or with the hand, or slowly by itself
      if (current) {
        let d = (Math.PI / 2 - Math.atan2(current.home.z, current.home.x) - theta) % TAU;
        if (d > Math.PI) d -= TAU;
        if (d < -Math.PI) d += TAU;
        theta += still ? d : d * Math.min(1, dt * 3.2);
      } else if (!drag) {
        vel *= Math.pow(0.03, dt);
        theta += vel * dt + (still || hover ? 0 : 0.06 * dt);
      }

      const ct = Math.cos(theta), st = Math.sin(theta);
      nodes.forEach((n, i) => {
        const g = clamp((now - n.born) / 750);
        n.mesh.visible = g > 0;
        const e = g >= 1 ? 1 : g <= 0 ? 0 : outBack(g);
        const from = n.parent?.home ?? n.home;
        const x = from.x + (n.home.x - from.x) * e, y = from.y + (n.home.y - from.y) * e, z = from.z + (n.home.z - from.z) * e;
        n.pos.set((x * ct - z * st) * stretch, y, x * st + z * ct);
        // an open page comes round to the front of the shelf it hides behind
        n.pull += ((n === current && n.kind === "page" ? 1 : 0) - n.pull) * (still ? 1 : Math.min(1, dt * 4));
        if (n.pull > 0.001 && n.parent) n.pos.lerp(p.copy(n.parent.pos).add(FRONT), n.pull);
        const hit = Math.exp(-Math.max(0, now - n.pulse) / 260);
        n.r = Math.max(0.0001, n.size * e * (1 + (n.kind === "you" ? 0.05 : 0.16) * (now < n.pulse ? 0 : hit)));
        n.mesh.position.copy(n.pos);
        n.mesh.scale.setScalar(n.r);
        n.mesh.rotation.y = -theta;
        const on = current ? near(n, current) : lit && now < litUntil ? n.from === lit || n.kind === "area" : true;
        if (n.edge) {
          // born in its app's color, then it dries to ink
          const warm = Math.max(clamp(1 - (now - n.born) / 2600), now < n.pulse ? 0 : clamp(1 - (now - n.pulse) / 900));
          n.edge.color.copy(c.copy(INK).lerp(n.tint, lit === n.from && now < litUntil && n.kind !== "area" ? 1 : warm));
          const ink = on ? (n === current ? 1 : REST_INK[n.kind]) : 0.1;
          n.edge.opacity += (ink - n.edge.opacity) * Math.min(1, dt * 6 + (still ? 1 : 0));
        }
        const q = n.parent ?? n;
        lineAt.set([q.pos.x, q.pos.y, q.pos.z, n.pos.x, n.pos.y, n.pos.z], i * 6);
        const a = g > 0 ? (n.kind === "area" ? 0.3 : 0.2) * (on ? 1 : 0.3) : 0;
        lineInk.set([0, 0, 0, a, 0, 0, 0, a], i * 8);
      });
      lineGeo.attributes.position.needsUpdate = true;
      lineGeo.attributes.color.needsUpdate = true;

      // in the closest views the center would sit behind the menu or the button: it steps back
      inkMat.color.lerp(c.copy(INK).lerp(paperMat.color, current && (small || current.kind === "page") ? 0.92 : 0), still ? 1 : Math.min(1, dt * 6));

      // the camera leans in on the open node, and back out
      const goDist = current ? (current.kind === "area" ? 11.5 : current.kind === "you" ? 16 : current.kind === "shelf" ? 9 : 7) * (small ? 1.35 : 1) : restDist;
      want.set(0, 0, 0);
      if (current) want.copy(current.pos);
      if (current && !small) want.y += goDist * 0.05;
      const k = still ? 1 : Math.min(1, dt * 3.2);
      if (Math.abs((current ? 1 : 0) - opened) > 0.0005) { opened += ((current ? 1 : 0) - opened) * k; place(); }
      target.lerp(want, k);
      dist += (goDist - dist) * k;
      fog.density = 0.4 / dist;
      camera.position.set(target.x, target.y + Math.sin(pitch) * dist, target.z + Math.cos(pitch) * dist);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);

      // ── over it: specks, then names ─────────────────────────────────────
      ctx.clearRect(0, 0, W, H);
      const perUnit = H / (2 * Math.tan((FOV * Math.PI) / 360));
      for (const n of nodes) {
        n.depth = p.copy(n.pos).applyMatrix4(camera.matrixWorldInverse).z * -1;
        p.copy(n.pos).project(camera);
        n.sx = (p.x * 0.5 + 0.5) * W;
        n.sy = (-p.y * 0.5 + 0.5) * H;
        n.sr = (n.r * perUnit) / Math.max(0.1, n.depth);
      }
      if (!still && now > builtAt && now > nextTrickle) {
        nextTrickle = now + 420; // it never stops filling
        const n = nodes[1 + Math.floor(Math.random() * (nodes.length - 1))];
        swarm(n.from, n, now + FLIGHT + 260, 4);
      }
      for (let i = specks.length - 1; i >= 0; i--) {
        const s = specks[i], q = (now - s.t0) / s.ms;
        if (q <= 0) continue;
        if (q >= 1) { s.to.pulse = now; specks.splice(i, 1); say(s); continue; }
        const spot = SPOTS[s.from];
        const x0 = (small ? spot[0] : spot[2]) * (W - panel * opened) + s.jx, y0 = (small ? spot[1] : spot[3]) * H + s.jy;
        const dx = s.to.sx - x0, dy = s.to.sy - y0;
        const mx = x0 + dx * 0.45 - dy * s.bend, my = y0 + dy * 0.45 + dx * s.bend;
        const at = (v: number) => { const e = inOut(clamp(v)), u = 1 - e; return [u * u * x0 + 2 * u * e * mx + e * e * s.to.sx, u * u * y0 + 2 * u * e * my + e * e * s.to.sy]; };
        const [x, y] = at(q), [tx, ty] = at(q - 0.035);
        ctx.strokeStyle = ctx.fillStyle = tintOf[s.from];
        ctx.globalAlpha = 0.28 * clamp(q * 8);
        ctx.lineWidth = s.size; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalAlpha = clamp(q * 8);
        ctx.beginPath(); ctx.arc(x, y, s.size, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // the beam: the open file is thrown out of its node, like light from a lens
      if (current) beamFrom = current;
      const card = host.querySelector<HTMLElement>(".hero-brain-card");
      if (card && beamFrom) {
        const r = card.getBoundingClientRect(), o = host.getBoundingClientRect(), n = beamFrom;
        const x0 = r.left - o.left, y0 = r.top - o.top, x1 = r.right - o.left, y1 = r.bottom - o.top;
        const a = small ? [n.sx - n.sr, n.sy, x0 + 18, y0 + 2] : [n.sx, n.sy - n.sr, x0 + 2, y0 + r.height * 0.22];
        const b = small ? [n.sx + n.sr, n.sy, x1 - 18, y0 + 2] : [n.sx, n.sy + n.sr, x0 + 2, y1 - 20];
        const g = ctx.createLinearGradient(n.sx, n.sy, small ? n.sx : x0, small ? y0 : n.sy);
        g.addColorStop(0, "rgba(0,0,0,.07)"); g.addColorStop(1, "rgba(0,0,0,.012)");
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[2], a[3]); ctx.lineTo(b[2], b[3]); ctx.lineTo(b[0], b[1]); ctx.closePath();
        ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,.1)";
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[2], a[3]); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[2], b[3]); ctx.stroke();
      }

      const kept: number[][] = [];
      // the one-liners, under the node they landed on
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i], q = (now - b.t0) / BIT_MS;
        if (q >= 1 || current) { bits.splice(i, 1); continue; }
        const px = small ? 12.5 : 14, h = px + 13;
        ctx.font = `500 ${px}px ${family}`;
        const w = ctx.measureText(b.text).width + 32;
        let x = Math.max(8, Math.min(W - w - 8, b.node.sx - w / 2));
        const y = b.node.sy + b.node.sr + 7 + 5 * (1 - clamp(q * 8));
        // a node still growing can carry it under a logo: it slides off to the side
        for (const k of SOURCES) {
          const s = SPOTS[k.key], lx = (small ? s[0] : s[2]) * W, ly = (small ? s[1] : s[3]) * H, r = small ? 30 : 38;
          if (y + h < ly - r || y > ly + r || x + w < lx - r || x > lx + r) continue;
          x = lx > W * 0.7 || (lx > W * 0.3 && b.node.sx < lx) ? lx - r - w : lx + r;
        }
        const box = [x - 3, y - 3, x + w + 3, y + h + 3];
        kept.push(box);
        ctx.globalAlpha = Math.min(clamp(q * 9), clamp((1 - q) * 6));
        ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2);
        ctx.fillStyle = "#fff"; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,.13)"; ctx.stroke();
        ctx.fillStyle = tintOf[b.from];
        ctx.beginPath(); ctx.arc(x + 13, y + h / 2, 3, 0, TAU); ctx.fill();
        ctx.fillStyle = "#111"; ctx.textAlign = "left";
        ctx.fillText(b.text, x + 22, y + h / 2 + px * 0.35);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      const order = nodes.filter((n) => n.kind !== "you" && now - n.born > 450).sort((a, b) => Number(b === current || b === hover) - Number(a === current || a === hover) || RANK[a.kind] - RANK[b.kind] || a.depth - b.depth);
      for (const n of order) {
        const strong = n === current || n === hover;
        if (small && !current && !strong && n.kind === "page") continue;
        const on = current ? near(n, current) : true;
        if (!on) continue;
        const size = (n.kind === "area" ? (small ? 14 : 16) : n.kind === "shelf" ? (small ? 11.5 : 13) : 11) + (strong ? 2 : 0);
        ctx.font = `${strong ? 600 : 500} ${size}px ${family}`;
        const w = ctx.measureText(n.label).width, y = n.sy - n.sr - 6;
        const b = [n.sx - w / 2 - 4, y - size, n.sx + w / 2 + 4, y + 4];
        if (b[0] < 4 || b[2] > W - 4 || kept.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
        // never across a globe standing in front of it
        if (!strong && nodes.some((o) => o !== n && o.depth < n.depth && o.mesh.visible && Math.abs(o.sx - n.sx) < o.sr + w / 2 && Math.abs(o.sy - (y - size / 2)) < o.sr + size / 2)) continue;
        kept.push(b);
        const far = clamp(1.25 - (n.depth - dist + 8) / 26);
        ctx.globalAlpha = (strong ? 1 : n.kind === "area" ? 0.95 : n.kind === "shelf" ? 0.75 : 0.6) * far * clamp((now - n.born - 450) / 300);
        ctx.lineWidth = 4; ctx.strokeStyle = "rgba(251,250,248,.9)";
        ctx.strokeText(n.label, n.sx, y);
        ctx.fillStyle = "#000";
        ctx.fillText(n.label, n.sx, y);
      }
      ctx.globalAlpha = 1;
    };

    // ── tap, hover, drag ──────────────────────────────────────────────────
    let drag: { x: number; moved: number } | null = null;
    const show = (n: Node | null) => {
      current = n && n.kind !== "you" ? n : null;
      lit = null;
      setOpen(current ? current.id : null);
      if (current) setShown(current.id);
      host.parentElement?.toggleAttribute("data-open", !!current);
      // its memories arrive as it opens
      if (current && !still) {
        const list = current.memories.length ? current.memories : nodes.filter((x) => x.parent === current).map((x): Memory => ["", x.from]);
        list.forEach((m, i) => swarm(m[1], current!, clock + FLIGHT + 200 + i * 160, 6));
      }
      if (current) track("cta_click", { cta_location: "hero_brain", button_label: `node ${current.label.toLowerCase()}` });
    };
    const nodeAt = (e: PointerEvent) => {
      const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const reach = e.pointerType === "mouse" ? 12 : 18;
      let best: Node | null = null, score = Infinity;
      for (const n of nodes) {
        if (!n.mesh.visible) continue;
        const d = Math.hypot(n.sx - x, n.sy - y) - n.sr;
        if (d < reach && Math.max(0, d) * 4 + n.depth < score) { score = Math.max(0, d) * 4 + n.depth; best = n; }
      }
      return best;
    };
    const down = (e: PointerEvent) => { drag = { x: e.clientX, moved: 0 }; vel = 0; holder.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!drag) {
        hover = e.pointerType === "mouse" ? nodeAt(e) : null;
        if (hover?.kind === "you") hover = null;
        holder.style.cursor = hover ? "pointer" : "grab";
        return;
      }
      const dx = e.clientX - drag.x;
      drag.x = e.clientX;
      drag.moved += Math.abs(dx);
      if (drag.moved < 6) return;
      if (current) show(null);
      theta -= (dx / W) * (small ? 3.2 : 4);
      vel = -(dx / W) * 60;
    };
    const up = (e: PointerEvent) => {
      const tap = drag && drag.moved < 6;
      drag = null;
      if (tap) show(nodeAt(e));
    };
    const cancel = () => { drag = null; };
    const leave = () => { hover = null; };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && current) show(null); };
    holder.addEventListener("pointerdown", down);
    holder.addEventListener("pointermove", move);
    holder.addEventListener("pointerup", up);
    holder.addEventListener("pointercancel", cancel);
    holder.addEventListener("pointerleave", leave);
    window.addEventListener("keydown", key);

    api.current = {
      at: (id) => { const n = nodes.find((x) => x.id === id); return n ? { x: n.sx, y: n.sy } : null; },
      open: (id) => show(id ? nodes.find((n) => n.id === id) ?? null : null),
      send: (k) => {
        show(null);
        lit = k;
        litUntil = clock + 4200;
        if (!still) nodes.filter((n) => n.from === k && n.kind !== "area" && n.mesh.visible).forEach((n, i) => swarm(k, n, clock + FLIGHT + 260 + i * 90, 7));
        track("cta_click", { cta_location: "hero_brain", button_label: `source ${k}` });
      },
    };

    // ── only while it's on screen ─────────────────────────────────────────
    const loop = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.001;
      last = t;
      draw(dt);
      raf = requestAnimationFrame(loop);
    };
    const run = () => {
      const go = seen && !document.hidden;
      if (go && !raf) { last = 0; raf = requestAnimationFrame(loop); }
      if (!go) { cancelAnimationFrame(raf); raf = 0; }
    };
    const ro = new ResizeObserver(() => { fit(); draw(0.001); });
    ro.observe(host);
    fit();
    dist = restDist;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    io.observe(host);
    document.addEventListener("visibilitychange", run);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("keydown", key);
      holder.removeEventListener("pointerdown", down);
      holder.removeEventListener("pointermove", move);
      holder.removeEventListener("pointerup", up);
      holder.removeEventListener("pointercancel", cancel);
      holder.removeEventListener("pointerleave", leave);
      nodes.forEach((n) => n.edge?.dispose());
      [ball, wire, inkMat, paperMat, lineGeo, lineMat].forEach((d) => d.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div ref={box} className="absolute inset-0 select-none">
      <div ref={world} className="hero-brain-world absolute inset-0" style={{ touchAction: "pan-y" }}>
        <canvas ref={flat} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
      </div>

      {SOURCES.map((s) => {
        const [x, y, wx, wy] = SPOTS[s.key];
        return (
          <button
            key={s.key}
            type="button"
            aria-label={s.label}
            onClick={() => api.current.send(s.key)}
            className="hero-brain-app absolute z-10 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-black/10 bg-white shadow-[0_6px_20px_rgba(0,0,0,0.08)] transition-transform hover:scale-105 md:h-16 md:w-16"
            style={{ "--x": `${x * 100}%`, "--y": `${y * 100}%`, "--wx": `${wx * 100}%`, "--wy": `${wy * 100}%` } as React.CSSProperties}
          >
            <span className="md:hidden"><Mark k={s.key} size={23} /></span>
            <span className="hidden md:inline"><Mark k={s.key} size={31} /></span>
          </button>
        );
      })}

      {/* the same areas for a keyboard or a screen reader */}
      <div className="sr-only">
        {AREAS.map((a) => <button key={a.label} type="button" onClick={() => api.current.open(a.label)}>{a.label}</button>)}
      </div>

      {shown && <HeroBrainFile id={shown} leaving={!open} nodeAt={nodeAt} onOpen={(id) => api.current.open(id)} onGone={() => setShown(null)} />}
    </div>
  );
}
