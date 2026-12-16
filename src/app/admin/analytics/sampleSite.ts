import { HOME_PARTS } from "./homepage";
import type { SiteEvent } from "./site";

// Synthetic site events for /admin/analytics?demo=1, so the "Site: what's
// working" area can be checked without the database. Deterministic; the
// shape follows the real site roughly (≈40% phone, most visits short).

type Ev = SiteEvent & { created_at: string };

export function sampleSiteEvents(days = 30, seed = 7, endMs = Date.UTC(2026, 11, 14)): Ev[] {
  let s = seed;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const out: Ev[] = [];
  const n = days * 22;
  for (let i = 0; i < n; i++) {
    const sid = `00000000-0000-4000-8000-${String(seed * 100000 + i).padStart(12, "0")}`;
    const vid = `v-${seed}-${i}`;
    const phone = rnd() < 0.4;
    const device = phone ? "phone" : "desktop";
    let t = endMs - rnd() * days * 86_400_000;
    const at = () => new Date((t += 1000 + rnd() * 4000)).toISOString();
    const ev = (event_name: string, metadata: Record<string, unknown> = {}, path = "/") =>
      out.push({ session_id: sid, visitor_id: vid, event_name, path, metadata: { device, ...metadata }, created_at: at() });

    const r = rnd();
    const landing = r < 0.78 ? "/" : r < 0.86 ? "/x" : r < 0.93 ? `/invite/C${i % 9}` : r < 0.97 ? "/blog/why-a-second-brain" : "/privacy";
    ev("pageview", {}, landing);
    let ms = 0;
    let started = false;
    if (landing === "/") {
      // how far down: phones give up sooner
      const keep = phone ? 0.68 : 0.8;
      let reached = 1;
      for (let k = 1; k < HOME_PARTS.length; k++) {
        const p = k === 3 ? keep - 0.22 : keep + 0.08; // a hard drop after "How it works"
        if (rnd() < p) reached = k + 1;
        else break;
      }
      for (let k = 0; k < reached; k++) {
        ev("section_view", { section_name: HOME_PARTS[k].section });
        const depth = (k + 1) / HOME_PARTS.length;
        for (const th of [25, 50, 75, 90]) if (depth * 100 >= th && depth * 100 - 100 / HOME_PARTS.length < th) ev("scroll_depth", { threshold: th });
        if (HOME_PARTS[k].section === "socials" && !started && rnd() < 0.18) ev("outbound_click", { host: rnd() < 0.6 ? "www.instagram.com" : "www.tiktok.com" });
        if (!started && rnd() < (HOME_PARTS[k].section === "phone_canvas" ? 0.09 : 0.012) * (phone ? 0.6 : 1)) {
          started = true;
          const where = k < 3 ? (rnd() < 0.8 ? "brain_hero" : "hero_nav") : k < 6 ? "pricing" : "cta_bottom";
          ev("cta_click", { cta_location: where, button_label: "start your brain", destination: phone ? "handoff" : "app_signup" });
        }
      }
      ms = reached <= 1 ? 2000 + rnd() * (phone ? 9000 : 14000) : 8000 + reached * (3000 + rnd() * 9000);
    } else if (landing === "/x") {
      if (rnd() < 0.07) ev("cta_click", { cta_location: "x_landing", button_label: "start free", destination: "app_signup" }, landing);
      ms = 3000 + rnd() * 30000;
    } else {
      ms = 2000 + rnd() * 25000;
      if (rnd() < 0.05) ev("outbound_click", { host: "x.com" }, landing);
    }
    if (rnd() < 0.08) {
      ev("pageview", {}, "/blog");
      if (rnd() < 0.2) ev("outbound_click", { host: "github.com" }, "/blog");
    }
    ev("page_engaged", { ms: Math.round(ms) }, landing);
  }
  return out.sort((a, b) => a.created_at.localeCompare(b.created_at));
}
