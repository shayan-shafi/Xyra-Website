// Admin navigation. Grouped by the job you came to do. An item is current when
// the URL is its href or under it (longest match wins). Email Ops keeps its
// /admin/growth/email URL; /admin/growth itself (the retired Growth tab)
// redirects (next.config.mjs) to the Users roster's waitlist view.

export type NavItem = { key: string; label: string; href: string };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Grow",
    items: [
      { key: "snapshot", label: "Snapshot", href: "/admin/snapshot" },
      { key: "analytics", label: "Analytics", href: "/admin/analytics" },
      { key: "funnel", label: "Funnel", href: "/admin/funnel" },
      { key: "referrals", label: "Referrals", href: "/admin/referrals" },
      { key: "codes", label: "Codes", href: "/admin/codes" },
      { key: "activity", label: "Activity", href: "/admin/activity" },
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
    items: [
      { key: "revenue", label: "Revenue", href: "/admin/revenue" },
      { key: "finance", label: "Finance", href: "/admin/finance" },
    ],
  },
  {
    label: "Tools",
    items: [
      { key: "experiments", label: "Experiments", href: "/admin/experiments" },
      { key: "email", label: "Email Ops", href: "/admin/growth/email" },
      { key: "changelog", label: "Changelog", href: "/admin/changelog" },
      { key: "blog", label: "Blog", href: "/admin/blog" },
      { key: "docs", label: "Docs", href: "/admin/docs" },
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
