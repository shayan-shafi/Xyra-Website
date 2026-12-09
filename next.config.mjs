/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      // The alpha application is retired (2026-12). Old /apply links (waitlist
      // emails, bookmarks, old X ads) go straight to app sign-up on a laptop
      // (2026-12-09); a phone goes to the home page, whose Start button offers
      // "send it to my laptop" (xyra is set up on a laptop). The query string
      // (utm_*, twclid) is carried over by Next; src=site_apply marks them.
      // Not permanent: browsers cache 308s forever.
      ...["/apply", "/apply/:path*"].flatMap((source) => [
        { source, has: [{ type: "header", key: "user-agent", value: ".*(iPhone|iPod|Android.*Mobile|Mobile.*Firefox|Windows Phone).*" }], destination: "/", permanent: false },
        { source, destination: "https://app.xyra.dev/create-account?src=site_apply", permanent: false },
      ]),
      // X ads point at the home page. A phone from an X ad goes to /x instead,
      // which leads with "leave your email, we'll send you the link" (the home
      // page hides that behind Start: 1 of 28 X phones sent it, 2026-12). The
      // query (utm_*, twclid) is carried over, so X keeps the credit, and the
      // emailed link carries it on to the laptop sign-up.
      {
        source: "/",
        has: [
          { type: "query", key: "utm_source", value: "(x|X|twitter|Twitter)" },
          { type: "header", key: "user-agent", value: ".*(iPhone|iPod|Android.*Mobile|Mobile.*Firefox|Windows Phone).*" },
        ],
        destination: "/x",
        permanent: false,
      },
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
