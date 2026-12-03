"use client";

import Link from "next/link";
import type { ComponentProps, MouseEvent } from "react";

/**
 * next/link for real routes, a plain <a> for same-page "#…" links.
 * next/link changes a hash with history.pushState, which never fires
 * `hashchange` — so the Roster / Tracker listeners (which filter and scroll on
 * "#roster-<segment>") never ran and Do-this links looked dead. Clicking the
 * same "#…" link twice re-fires it, so it re-applies after you clear a filter.
 */
export function HrefLink({ href, onClick, ...rest }: ComponentProps<typeof Link> & { href: string }) {
  if (!href.startsWith("#")) return <Link href={href} onClick={onClick} {...rest} />;
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (window.location.hash === href) window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  return <a href={href} onClick={click} {...(rest as ComponentProps<"a">)} />;
}
