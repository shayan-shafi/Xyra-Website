/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      // The alpha application is retired (2026-12): anyone can start a brain from
      // the home page. Old /apply links and X ads land there; the query string
      // (utm_*, twclid) is carried over by Next.
      { source: "/apply", destination: "/", permanent: true },
      { source: "/apply/:path*", destination: "/", permanent: true },
      // The admin Growth tab is retired; its waitlist lives in the Users roster.
      // Exact path only: Email Ops stays at /admin/growth/email.
      { source: "/admin/growth", destination: "/admin/users?view=waitlist", permanent: false },
      // No admin home page: /admin opens the first tab.
      { source: "/admin", destination: "/admin/analytics", permanent: false },
    ];
  },
  async rewrites() {
    return [
      // iOS password autofill / "save to Passwords" (see the route's header).
      { source: "/.well-known/apple-app-site-association", destination: "/api/apple-app-site-association" },
    ];
  },
};

export default nextConfig;
