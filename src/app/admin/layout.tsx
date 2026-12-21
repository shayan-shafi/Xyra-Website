import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import { AdminShell } from "./_ui/AdminShell";
import { TeamBrowser } from "./_ui/TeamBrowser";
import { uiFont } from "./_ui/fonts";
import "./_ui/tokens.css";

// Shared frame for every /admin page: fonts, tokens, theme, and the nav shell.
// Auth is unchanged: each page still checks the cookie itself and renders
// <LoginForm /> when it fails. This layout only decides whether to draw the
// nav around the page (never for a logged-out visitor).

export const metadata: Metadata = {
  title: { default: "Admin · xyra", template: "%s · xyra admin" },
  robots: { index: false, follow: false },
};

// Runs before paint so a saved light/dark choice doesn't flash.
const THEME_SCRIPT = `try{var t=localStorage.getItem("xyra-admin-theme");if(t==="light"||t==="dark")document.currentScript.parentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  const authed = !!token && isValidAdminToken(token);
  return (
    <div className={`ui-root min-h-screen ${uiFont.variable}`} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      {authed && <TeamBrowser />}
      {authed ? <AdminShell>{children}</AdminShell> : children}
    </div>
  );
}
