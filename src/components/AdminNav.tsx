import Link from "next/link";
import LogoutButton from "./LogoutButton";

// Branded admin header + section nav. Server-rendered, reused by
// /admin/analytics, /admin/growth, and /admin/growth/email. The admin auth
// cookie is path-scoped to /admin, so all three sit behind the same gate.
type AdminSection = "analytics" | "funnel" | "growth" | "referrals" | "users" | "retention" | "revenue" | "email" | "feedback" | "blog" | "changelog";

const LINKS: { key: AdminSection; label: string; href: string }[] = [
  { key: "analytics", label: "Analytics", href: "/admin/analytics" },
  { key: "funnel", label: "Funnel", href: "/admin/funnel" },
  { key: "growth", label: "Growth", href: "/admin/growth" },
  { key: "referrals", label: "Referrals", href: "/admin/referrals" },
  { key: "users", label: "Users", href: "/admin/users" },
  { key: "retention", label: "Retention", href: "/admin/retention" },
  { key: "revenue", label: "Revenue", href: "/admin/revenue" },
  { key: "email", label: "Email Ops", href: "/admin/growth/email" },
  { key: "feedback", label: "Feedback", href: "/admin/feedback" },
  { key: "changelog", label: "Changelog", href: "/admin/changelog" },
  { key: "blog", label: "Blog", href: "/admin/blog" },
];

export default function AdminNav({ current }: { current: AdminSection }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-8 pb-4 border-b border-gray-200">
      {/* Wordmark */}
      <Link href="/admin/analytics" className="flex items-center gap-2.5 group">
        <span className="font-[family-name:var(--font-playfair)] text-xl font-semibold text-black leading-none">xyra</span>
        <span className="font-[family-name:var(--font-jetbrains)] text-[10px] uppercase tracking-[0.18em] text-gray-400 mt-0.5">Admin</span>
      </Link>

      {/* Section pills + logout */}
      <nav className="flex flex-wrap items-center gap-1.5">
        {LINKS.map(l => (
          <Link
            key={l.key}
            href={l.href}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors font-[family-name:var(--font-jetbrains)] tracking-wide ${
              current === l.key
                ? "bg-black text-white"
                : "bg-white text-gray-600 border border-gray-200 hover:border-gray-400 hover:text-gray-900"
            }`}
          >
            {l.label}
          </Link>
        ))}
        <span className="mx-1 h-4 w-px bg-gray-200" aria-hidden="true" />
        <LogoutButton />
      </nav>
    </div>
  );
}
