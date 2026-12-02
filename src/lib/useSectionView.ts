"use client";

import { useEffect, useRef } from "react";
import { trackOncePerSession } from "@/lib/analytics";

// Fires `section_view` exactly once per session the first time the ref'd
// element is really on screen: 25% of it visible, OR (for sections taller
// than the viewport, which can never be 25% visible at once) it fills at
// least half the viewport. Returns a ref to attach to the section root.
export function useSectionView<T extends Element = HTMLElement>(sectionName: string) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof IntersectionObserver === "undefined") return;
    const el = ref.current;
    if (!el) return;

    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const fillsViewport = entry.intersectionRect.height >= window.innerHeight * 0.5;
          if (entry.isIntersecting && (entry.intersectionRatio >= 0.25 || fillsViewport)) {
            trackOncePerSession(`section:${sectionName}`, "section_view", {
              section_name: sectionName,
            });
            obs.disconnect();
            break;
          }
        }
      },
      { threshold: [0, 0.05, 0.1, 0.25, 0.5] },
    );

    obs.observe(el);
    return () => obs.disconnect();
  }, [sectionName]);

  return ref;
}
