"use client";

// ─── OgCard ──────────────────────────────────────────────────────────────────
// The link cover, 1200×630: the web app's brain (dark theme — black, the
// off-white "you" core, wireframe area globes, Playfair labels; same materials
// as hero/BrainWorldCanvas) with every AI that reads it plugged into "you".
// The scene is laid out by hand here, not BrainWorldCanvas's ring, so nothing
// overlaps at this size. X lays the page title over the bottom left, so
// nothing that matters sits there.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { AgentMark, type AgentName } from "@/components/hero/stickers";

const W = 1200;
const H = 630;
const INK = 0xede9dc;
const INK_CSS = "#ede9dc";
const MUTED = "#8a877f";
const PAPER = 0x000000;

// the brain's window on the card, and where "you" lands in it (the camera looks at the origin)
const STAGE = { left: 470, top: 10, width: 740, height: 630 };
const YOU = { x: STAGE.left + STAGE.width / 2, y: STAGE.top + STAGE.height / 2 };

type Kid = { label: string; out: number; side: number; dy: number };
type Area = { label: string; angle: number; y?: number; kids: Kid[] };
// angle in degrees around "you" (0 = right, 90 = toward the camera); a kid sits
// `out` further from "you", `side` along the ring, `dy` up
const AREAS: Area[] = [
  { label: "Health", angle: 4, y: 0.3, kids: [{ label: "Workouts", out: 1.9, side: -1.3, dy: 1.4 }, { label: "Sleep", out: 2.1, side: 0.4, dy: -1.7 }] },
  { label: "Work", angle: 62, kids: [{ label: "Career", out: 2.3, side: -0.4, dy: 0.6 }, { label: "Meetings", out: 0.9, side: 1.9, dy: -1.3 }] },
  { label: "Learning", angle: 122, y: 0.2, kids: [{ label: "Exams", out: 1.6, side: 0.6, dy: -1.5 }] },
  { label: "Social", angle: 180, y: -0.1, kids: [{ label: "Family", out: 1.7, side: 1.2, dy: 1.5 }, { label: "Friends", out: 1.8, side: -1.3, dy: -1.2 }] },
  { label: "Goals", angle: 226, y: 0.2, kids: [{ label: "Bench 225", out: 1.8, side: -0.8, dy: 1.4 }] },
  { label: "Finance", angle: 316, y: 0.1, kids: [{ label: "Budget", out: 1.8, side: 1.0, dy: 1.3 }] },
];

const AGENTS: AgentName[] = ["claude", "chatgpt", "gemini", "perplexity", "grok", "muse"];
const AGENT_LABEL: Record<AgentName, string> = {
  claude: "claude",
  chatgpt: "chatgpt",
  gemini: "gemini",
  perplexity: "perplexity",
  grok: "grok",
  muse: "meta ai",
};
// tiles: a row under the headline; each wires into "you"
const TILE = 58;
const TILE_GAP = 14;
const TILES_TOP = 366;
const TILES_LEFT = 72;
const tileCenter = (i: number) => ({ x: TILES_LEFT + i * (TILE + TILE_GAP) + TILE / 2, y: TILES_TOP + TILE / 2 });

function Brain() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(PAPER, 0.022);

    const camera = new THREE.PerspectiveCamera(42, STAGE.width / STAGE.height, 0.1, 100);
    camera.position.set(0, 9.5, 20.5);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(2);
    renderer.setSize(STAGE.width, STAGE.height);
    el.appendChild(renderer.domElement);

    const labels = new CSS2DRenderer();
    labels.setSize(STAGE.width, STAGE.height);
    labels.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none;";
    el.appendChild(labels.domElement);

    const world = new THREE.Group();
    world.rotation.z = -0.08;
    scene.add(world);

    const label = (text: string, size: number, color: string, weight: number, lift: number, parent: THREE.Object3D) => {
      const d = document.createElement("div");
      d.textContent = text;
      d.style.cssText = `color:${color};font-family:var(--font-playfair),'Playfair Display',serif;font-size:${size}px;font-weight:${weight};white-space:nowrap;text-shadow:0 0 6px #000,0 0 2px #000;`;
      const o = new CSS2DObject(d);
      o.position.set(0, lift, 0);
      parent.add(o);
    };

    const globe = (r: number, at: THREE.Vector3) => {
      const geo = new THREE.SphereGeometry(r, 32, 32);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: PAPER }));
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: INK })));
      m.position.copy(at);
      world.add(m);
      return m;
    };

    const line = (a: THREE.Vector3, b: THREE.Vector3, opacity: number) => {
      const g = new THREE.BufferGeometry().setFromPoints([a, b]);
      world.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity })));
    };

    const you = new THREE.Mesh(new THREE.SphereGeometry(1.7, 48, 48), new THREE.MeshBasicMaterial({ color: INK }));
    world.add(you);
    label("you", 40, INK_CSS, 700, 2.25, you);

    const R = 5.6;
    for (const a of AREAS) {
      const t = (a.angle * Math.PI) / 180;
      const dir = new THREE.Vector3(Math.cos(t), 0, Math.sin(t));
      const pos = dir.clone().multiplyScalar(R).setY(a.y ?? 0);
      const g = globe(0.62, pos);
      line(new THREE.Vector3(), pos, 0.3);
      label(a.label, 22, INK_CSS, 500, 1.05, g);
      for (const k of a.kids) {
        const kp = pos.clone().addScaledVector(dir, k.out).addScaledVector(new THREE.Vector3(-dir.z, 0, dir.x), k.side).setY(pos.y + k.dy);
        const kg = globe(0.36, kp);
        line(pos, kp, 0.18);
        label(k.label, 15, MUTED, 400, 0.7, kg);
      }
    }

    let raf = 0;
    const draw = () => {
      renderer.render(scene, camera);
      labels.render(scene, camera);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      el.innerHTML = "";
    };
  }, []);

  return <div ref={ref} style={{ position: "absolute", ...STAGE }} />;
}

export default function OgCard() {
  const SANS = "var(--font-schibsted), sans-serif";
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 2147483647, background: "#000" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, overflow: "hidden", background: "#000" }}>
        {/* the wires: every AI into "you" (under the brain, so globes sit on top) */}
        <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
          {AGENTS.map((a, i) => {
            const c = tileCenter(i);
            const sy = c.y - TILE / 2;
            // up out of the tile, then a long swing into "you"; each a little higher than the last
            const d = `M ${c.x} ${sy} C ${c.x} ${sy - 90 - i * 10}, ${YOU.x - 260} ${YOU.y - 10 - i * 14}, ${YOU.x} ${YOU.y}`;
            return <path key={a} d={d} fill="none" stroke={INK_CSS} strokeOpacity={0.28} strokeWidth={1.25} strokeDasharray="3 5" />;
          })}
        </svg>

        <Brain />

        <div style={{ position: "absolute", left: 72, top: 44, color: INK_CSS }}>
          <div style={{ fontFamily: "var(--font-playfair), serif", fontWeight: 600, fontSize: 118, lineHeight: 1, letterSpacing: -3 }}>xyra</div>
          <div style={{ fontFamily: SANS, fontWeight: 500, fontSize: 44, lineHeight: 1.06, letterSpacing: "-0.035em", marginTop: 34 }}>
            your brain,
            <br />
            <span style={{ color: MUTED }}>in every AI.</span>
          </div>
        </div>

        {AGENTS.map((a, i) => (
          <div
            key={a}
            title={AGENT_LABEL[a]}
            style={{
              position: "absolute",
              left: TILES_LEFT + i * (TILE + TILE_GAP),
              top: TILES_TOP,
              width: TILE,
              height: TILE,
              borderRadius: 15,
              background: INK_CSS,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 0 1px rgba(255,255,255,0.06), 0 10px 30px rgba(0,0,0,0.6)",
            }}
          >
            <AgentMark name={a} size={30} />
          </div>
        ))}

        <div style={{ position: "absolute", left: 72, top: 446, fontFamily: SANS, fontSize: 19, color: MUTED }}>
          tell it once. every AI you use knows you.
        </div>
      </div>
    </div>
  );
}
