"use client";

// ─── DocsBrain ───────────────────────────────────────────────────────────────
// The docs' brain: the site's ink-on-paper world (hero/BrainWorldCanvas: a
// solid nucleus, wireframe globes, faint spokes) with xyra's eight real
// folders. Pick a persona and the world turns that person's main folder to
// the front, inks their folders, dims the rest, and pops in the shelves that
// person would have ("cs 101", "meetings", "stack"). No persona: it idles,
// spinning slowly. Nothing is rebuilt on a persona change; every node eases
// toward its target each frame.
//
// Cheap on purpose: one small scene, DPR ≤ 2, the loop stops while the canvas
// is off screen, and reduced motion holds it still.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { isWebGLAvailable } from "@/lib/webgl";
import type { PersonaKey } from "@/lib/docsModel";

export const FOLDERS = ["health", "work", "finance", "personal", "goals", "learning", "social", "other"] as const;
type Folder = (typeof FOLDERS)[number];

type Look = { focus: Folder[]; shelves: Partial<Record<Folder, string[]>> };

/** What each persona's brain looks like: their main folders and a few shelves. */
export const PERSONA_BRAIN: Record<PersonaKey | "none", Look> = {
  none: { focus: [], shelves: { health: ["sleep"], work: ["meetings"], personal: ["about me"], learning: ["reading"] } },
  student: { focus: ["learning", "goals", "health"], shelves: { learning: ["cs 101", "bio 110", "midterms"], goals: ["this term"], health: ["sleep"] } },
  working: { focus: ["work", "personal", "finance"], shelves: { work: ["meetings", "the launch", "decisions"], personal: ["about me"], finance: ["expenses"] } },
  building: { focus: ["work", "learning", "goals"], shelves: { work: ["stack", "decisions", "conventions"], learning: ["papers"], goals: ["ship v2"] } },
  everyone: { focus: ["personal", "health", "goals"], shelves: { personal: ["about me", "allergies"], health: ["sleep", "runs"], goals: ["half marathon"] } },
};

// docs.xyra.dev is always night (2026-12-10): paper is the night canvas, ink the light line.
const PAPER = 0x0e0e0d;
const INK = 0xecebe8;
const INK_C = new THREE.Color(INK);
const R = 4.8; // folder orbit
const SOFT_C = new THREE.Color(0x3b3a38);
const easeTo = (cur: number, target: number, k: number) => cur + (target - cur) * k;

type FolderNode = { key: Folder; angle: number; mesh: THREE.Mesh; fill: THREE.MeshBasicMaterial; edge: THREE.LineBasicMaterial; spoke: THREE.LineBasicMaterial; label: HTMLDivElement; emph: number };
type MoonNode = { owner: string; mesh: THREE.Mesh; spoke: THREE.Line; label: HTMLDivElement; scale: number };

export default function DocsBrain({ persona, className = "" }: { persona: PersonaKey | null; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const personaRef = useRef<PersonaKey | null>(persona);
  personaRef.current = persona;

  useEffect(() => {
    const el = ref.current;
    if (!el || !isWebGLAvailable()) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, el.clientWidth / Math.max(1, el.clientHeight), 0.1, 100);
    camera.position.set(0, 8.2, 13.6);
    camera.lookAt(0, -0.5, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);

    const labels = new CSS2DRenderer();
    labels.setSize(el.clientWidth, el.clientHeight);
    labels.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none;";
    el.appendChild(labels.domElement);

    const trash: { dispose: () => void }[] = [];
    const world = new THREE.Group();
    scene.add(world);

    const label = (text: string, size: number, weight = 400) => {
      const d = document.createElement("div");
      d.textContent = text;
      d.style.cssText = `font: ${weight} ${size}px/1 var(--font-schibsted), system-ui, sans-serif; color:#ecebe8; white-space:nowrap; letter-spacing:-0.01em; text-shadow:0 0 3px #0e0e0d,0 0 3px #0e0e0d; transition: opacity .45s ease, font-weight .2s;`;
      return d;
    };

    // nucleus: "you"
    const nucGeo = new THREE.SphereGeometry(0.95, 40, 40);
    const nucMat = new THREE.MeshBasicMaterial({ color: INK });
    trash.push(nucGeo, nucMat);
    const nucleus = new THREE.Mesh(nucGeo, nucMat);
    world.add(nucleus);
    const you = new CSS2DObject(label("you", 18, 600));
    you.position.set(0, 1.5, 0);
    nucleus.add(you);

    const globeGeo = new THREE.SphereGeometry(0.46, 28, 28);
    const globeEdges = new THREE.EdgesGeometry(globeGeo);
    const moonGeo = new THREE.SphereGeometry(0.2, 18, 18);
    const moonEdges = new THREE.EdgesGeometry(moonGeo);
    trash.push(globeGeo, globeEdges, moonGeo, moonEdges);

    const folders: FolderNode[] = FOLDERS.map((key, i) => {
      const angle = (i / FOLDERS.length) * Math.PI * 2;
      const pos = new THREE.Vector3(Math.cos(angle) * R, (i % 2 ? 0.35 : -0.35), Math.sin(angle) * R);
      const fill = new THREE.MeshBasicMaterial({ color: PAPER });
      const edge = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 1 });
      trash.push(fill, edge);
      const mesh = new THREE.Mesh(globeGeo, fill);
      mesh.position.copy(pos);
      mesh.add(new THREE.LineSegments(globeEdges, edge));
      world.add(mesh);
      const spoke = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.16 });
      const sg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), pos.clone()]);
      trash.push(spoke, sg);
      world.add(new THREE.Line(sg, spoke));
      const div = label(key, 14);
      const lo = new CSS2DObject(div);
      lo.position.set(0, 0.82, 0);
      mesh.add(lo);
      return { key, angle, mesh, fill, edge, spoke, label: div, emph: 0 };
    });

    // every persona's shelves, made once; shown by scale
    const moons: MoonNode[] = [];
    for (const [who, look] of Object.entries(PERSONA_BRAIN)) {
      for (const [folder, names] of Object.entries(look.shelves) as [Folder, string[]][]) {
        const f = folders.find((x) => x.key === folder)!;
        names.forEach((name, j) => {
          const n = names.length;
          const out = new THREE.Vector3(Math.cos(f.angle), 0, Math.sin(f.angle));
          const side = new THREE.Vector3(-out.z, 0, out.x);
          // a small fan above the folder, a little outward, never in front of it
          const spread = n === 1 ? 0 : (j / (n - 1) - 0.5) * 2.9;
          const pos = f.mesh.position.clone().addScaledVector(out, 0.3).addScaledVector(side, spread).add(new THREE.Vector3(0, 1.85 - Math.abs(spread) * 0.22, 0));
          const mat = new THREE.MeshBasicMaterial({ color: PAPER });
          const em = new THREE.LineBasicMaterial({ color: INK });
          trash.push(mat, em);
          const mesh = new THREE.Mesh(moonGeo, mat);
          mesh.position.copy(pos);
          mesh.add(new THREE.LineSegments(moonEdges, em));
          mesh.scale.setScalar(0.001);
          world.add(mesh);
          const lg = new THREE.BufferGeometry().setFromPoints([f.mesh.position.clone(), pos.clone()]);
          const lm = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0 });
          trash.push(lg, lm);
          const spoke = new THREE.Line(lg, lm);
          world.add(spoke);
          const div = label(name, 12);
          div.style.opacity = "0";
          div.style.color = "#c8c6c1";
          const lo = new CSS2DObject(div);
          lo.position.set(0, 0.46, 0);
          mesh.add(lo);
          moons.push({ owner: who, mesh, spoke, label: div, scale: 0 });
        });
      }
    }

    let raf = 0;
    let visible = true;
    let last = performance.now();
    let shown: string | null = null;
    world.rotation.y = 0.4;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const who = personaRef.current ?? "none";
      const look = PERSONA_BRAIN[who];
      const k = still ? 1 : 1 - Math.pow(0.0015, dt); // ~same feel at any frame rate

      // turn the main folder to the front (+z), or idle-spin
      if (look.focus.length) {
        const f = folders.find((x) => x.key === look.focus[0])!;
        // front-right, not dead center: dead center sits under "you"
        const target = f.angle - (Math.PI / 2 - 0.38);
        let d = (target - world.rotation.y) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        world.rotation.y += d * k * 0.6;
      } else if (!still) {
        world.rotation.y += dt * 0.12;
      }

      for (const f of folders) {
        // the main folder in ink, the persona's other folders soft, the rest faded
        const main = look.focus[0] === f.key;
        const on = look.focus.includes(f.key);
        const dim = look.focus.length > 0 && !on;
        f.emph = easeTo(f.emph, main ? 1 : on ? 0.5 : 0, k);
        if (f.emph > 0.5) f.fill.color.copy(SOFT_C).lerp(INK_C, (f.emph - 0.5) * 2);
        else f.fill.color.setHex(PAPER).lerp(SOFT_C, f.emph * 2);
        f.edge.opacity = dim ? 0.22 : 1;
        f.spoke.opacity = 0.16 + f.emph * 0.3;
        f.mesh.scale.setScalar(1 + Math.max(0, f.emph - 0.5) * 0.3);
      }
      for (const m of moons) {
        const on = m.owner === who;
        m.scale = easeTo(m.scale, on ? 1 : 0, k);
        m.mesh.scale.setScalar(Math.max(0.001, m.scale));
        m.mesh.visible = m.scale > 0.01;
        (m.spoke.material as THREE.LineBasicMaterial).opacity = m.scale * 0.3;
      }
      // DOM labels only change when the persona does
      if (shown !== who) {
        shown = who;
        for (const f of folders) {
          const on = look.focus.includes(f.key);
          f.label.style.fontWeight = on ? "600" : "400";
          f.label.style.opacity = look.focus.length && !on ? "0.18" : "1";
        }
        for (const m of moons) m.label.style.opacity = m.owner === who ? "1" : "0";
      }

      renderer.render(scene, camera);
      labels.render(scene, camera);
    };
    frame();

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      last = performance.now();
    });
    io.observe(el);
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth, h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      // narrow boxes: back the camera off so the whole ring fits
      camera.position.setLength(w / h < 1 ? 17 + (1 - w / h) * 9 : 15);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      labels.setSize(w, h);
    });
    ro.observe(el);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      trash.forEach((t) => t.dispose());
      renderer.dispose();
      el.replaceChildren();
    };
  }, []);

  return <div ref={ref} aria-hidden className={`relative ${className}`} />;
}
