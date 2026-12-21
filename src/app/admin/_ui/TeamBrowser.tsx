"use client";

import { useEffect } from "react";
import { optOut } from "@/lib/analytics";

// Opening the admin marks this browser as the team's (2026-12-21, Cole: team
// visits are never traffic): xyra.dev stops tracking it, so the homepage and
// docs browsing a founder does from here never reach the numbers. To see the
// site as a visitor, use a private window. Browsers that opened /admin before
// this are left out by their visitor id (lib/hiddenPeople teamBrowsers).
export function TeamBrowser() {
  useEffect(() => {
    optOut();
  }, []);
  return null;
}
