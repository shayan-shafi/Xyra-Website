// Admin navigation. Grouped by the job you came to do. `match` is the URL
// prefix that marks the item current (longest match wins, so Email Ops at
// /admin/growth/email beats Growth at /admin/growth).

export type NavItem = { key: string; label: string; href: string };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Grow",
    items: [
      { key: "analytics", label: "Analytics", href: "/admin/analytics" },
      { key: "funnel", label: "Funnel", href: "/admin/funnel" },
      { key: "growth", label: "Growth", href: "/admin/growth" },
      { key: "referrals", label: "Referrals", href: "/admin/referrals" },
    ],
  },
  {
    label: "Users",
    items: [
      { key: "users", label: "Users", href: "/admin/users" },
      { key: "retention", label: "Retention", href: "/admin/retention" },
      { key: "feedback", label: "Feedback", href: "/admin/feedback" },
    ],
  },
  {
    label: "Money",
    items: [{ key: "revenue", label: "Revenue", href: "/admin/revenue" }],
  },
  {
    label: "Tools",
    items: [
      { key: "email", label: "Email Ops", href: "/admin/growth/email" },
      { key: "changelog", label: "Changelog", href: "/admin/changelog" },
      { key: "blog", label: "Blog", href: "/admin/blog" },
    ],
  },
];

const ALL = NAV.flatMap((g) => g.items);

export function currentNav(pathname: string): NavItem | null {
  let best: NavItem | null = null;
  for (const item of ALL) {
    if (pathname === item.href || pathname.startsWith(item.href + "/")) {
      if (!best || item.href.length > best.href.length) best = item;
    }
  }
  return best;
}
