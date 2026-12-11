"use client";

import dynamic from "next/dynamic";
import type { PersonaKey } from "@/lib/docsModel";

// A persona hub's brain: the front page's world, held on that person's folders.
const DocsBrain = dynamic(() => import("./DocsBrain"), { ssr: false });

export default function PersonaBrain({ persona, className = "" }: { persona: PersonaKey; className?: string }) {
  return <DocsBrain persona={persona} className={className} />;
}
