// Superseded by the admin shell (src/app/admin/_ui/AdminShell.tsx), which the
// admin layout draws around every page. Kept as a no-op so tabs that haven't
// been rebuilt yet still compile; delete the <AdminNav> line when a tab is
// rebuilt on the design system, and delete this file once none are left.
type AdminSection = "analytics" | "funnel" | "growth" | "referrals" | "users" | "retention" | "revenue" | "email" | "feedback" | "blog" | "changelog";

export default function AdminNav(props: { current: AdminSection }) {
  void props;
  return null;
}
