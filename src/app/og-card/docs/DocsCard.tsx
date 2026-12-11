"use client";

// ─── DocsCard ────────────────────────────────────────────────────────────────
// docs.xyra.dev's link cover, 1200×630, in the docs' own look (night canvas
// with the "+" grid, lowercase sans labels — components/docs/DocsBrain): the
// "xyra docs" lockup, the front page's "who are you?" picker with student
// picked, and the brain lit up the way the front page lights it when you
// hover student. The scene is laid out by hand so nothing overlaps at this
// size; X lays the page title over the bottom left, so nothing sits there.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";

const W = 1200;
const H = 630;
const PAPER = 0x0e0e0d;
const INK = 0xecebe8;
const SOFT = 0x3b3a38;
const INK_CSS = "#ecebe8";
const MUTED = "#a09e9a";
const FAINT = "#7a7874";
const SANS = "var(--font-schibsted), system-ui, sans-serif";
const GRID = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='30' height='30'%3E%3Cpath d='M15 12v6M12 15h6' stroke='rgba(255,255,255,0.07)' stroke-width='1'/%3E%3C/svg%3E")`;

const STAGE = { left: 545, top: 8, width: 640, height: 630 };

type Kid = { label: string; out: number; side: number; dy: number };
type Folder = { label: string; angle: number; y?: number; on?: boolean; kids?: Kid[] };
// angle in degrees around "you" (0 = right, 90 = toward the camera); `on` =
// a student's folder (filled, bold, with its shelves out), the rest dimmed
const FOLDERS: Folder[] = [
  { label: "learning", angle: 112, on: true, kids: [{ label: "classes", out: 1.2, side: 1.3, dy: -0.1 }, { label: "exams", out: 1.0, side: -0.5, dy: -1.7 }] },
  { label: "goals", angle: 164, y: 0.2, on: true, kids: [{ label: "gpa", out: 1.6, side: 0.5, dy: 1.3 }] },
  { label: "health", angle: 10, y: 0.2, on: true, kids: [{ label: "sleep", out: 1.0, side: -1.4, dy: 1.4 }] },
  { label: "work", angle: 60 },
  { label: "social", angle: 214 },
  { label: "personal", angle: 250, y: 0.2 },
  { label: "finance", angle: 318 },
];

const ROWS: { label: string; line: string; on?: boolean }[] = [
  { label: "student", line: "classes, due dates, exams", on: true },
  { label: "working", line: "meetings, projects, decisions" },
  { label: "building", line: "claude code, cursor, your team" },
  { label: "curious", line: "introduce yourself once" },
];

function Brain() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(PAPER, 0.02);

    const camera = new THREE.PerspectiveCamera(40, STAGE.width / STAGE.height, 0.1, 100);
    camera.position.set(0, 11.5, 18.5);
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
    world.rotation.z = -0.06;
    scene.add(world);

    const label = (text: string, size: number, weight: number, color: string, opacity: number, lift: number, parent: THREE.Object3D) => {
      const d = document.createElement("div");
      d.textContent = text;
      d.style.cssText = `font:${weight} ${size}px/1 ${SANS};color:${color};opacity:${opacity};white-space:nowrap;letter-spacing:-0.01em;text-shadow:0 0 4px #0e0e0d,0 0 4px #0e0e0d;`;
      const o = new CSS2DObject(d);
      o.position.set(0, lift, 0);
      parent.add(o);
    };

    const globe = (r: number, at: THREE.Vector3, fill: number, edgeOpacity: number) => {
      const geo = new THREE.SphereGeometry(r, 32, 32);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: fill }));
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: edgeOpacity })));
      m.position.copy(at);
      world.add(m);
      return m;
    };

    const line = (a: THREE.Vector3, b: THREE.Vector3, opacity: number) => {
      const g = new THREE.BufferGeometry().setFromPoints([a, b]);
      world.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity })));
    };

    const you = new THREE.Mesh(new THREE.SphereGeometry(1.6, 48, 48), new THREE.MeshBasicMaterial({ color: INK }));
    world.add(you);
    label("you", 30, 600, INK_CSS, 1, 2.2, you);

    const R = 5.1;
    for (const f of FOLDERS) {
      const t = (f.angle * Math.PI) / 180;
      const dir = new THREE.Vector3(Math.cos(t), 0, Math.sin(t));
      const pos = dir.clone().multiplyScalar(R).setY(f.y ?? 0);
      const g = globe(0.6, pos, f.on ? SOFT : PAPER, f.on ? 1 : 0.45);
      line(new THREE.Vector3(), pos, f.on ? 0.32 : 0.12);
      label(f.label, 21, f.on ? 600 : 400, INK_CSS, f.on ? 1 : 0.35, 1.0, g);
      for (const k of f.kids ?? []) {
        const kp = pos.clone().addScaledVector(dir, k.out).addScaledVector(new THREE.Vector3(-dir.z, 0, dir.x), k.side).setY(pos.y + k.dy);
        const kg = globe(0.34, kp, PAPER, 1);
        line(pos, kp, 0.22);
        label(k.label, 16, 400, "#c8c6c1", 1, 0.66, kg);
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

export default function DocsCard() {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 2147483647, background: "#0e0e0d" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, overflow: "hidden", backgroundColor: "#0e0e0d", backgroundImage: GRID, backgroundSize: "30px 30px", fontFamily: SANS }}>
        <Brain />

        <div style={{ position: "absolute", left: 72, top: 62, display: "flex", alignItems: "baseline", gap: 14 }}>
          <span style={{ fontFamily: "var(--font-playfair), serif", fontWeight: 500, fontSize: 84, lineHeight: 1, letterSpacing: -2, color: INK_CSS }}>xyra</span>
          <span style={{ fontSize: 46, fontWeight: 400, letterSpacing: "-0.02em", color: MUTED }}>docs</span>
        </div>

        <div style={{ position: "absolute", left: 72, top: 214, width: 440 }}>
          <div style={{ fontSize: 17, fontWeight: 500, color: MUTED }}>who are you?</div>
          <div style={{ marginTop: 14, borderTop: "1px solid rgba(236,235,232,0.09)" }}>
            {ROWS.map((r) => (
              <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 18, height: 66, borderBottom: "1px solid rgba(236,235,232,0.09)" }}>
                <span style={{ width: 124, fontSize: 27, fontWeight: 600, letterSpacing: "-0.02em", color: r.on ? INK_CSS : "rgba(236,235,232,0.72)" }}>{r.label}</span>
                <span style={{ flex: 1, fontSize: 17, color: MUTED }}>{r.line}</span>
                <span style={{ fontSize: 20, color: r.on ? INK_CSS : FAINT, transform: r.on ? "translateX(3px)" : undefined }}>→</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
