export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { Card, Details, EmptyState, Page, PageHeader } from "../_ui";
import { fetchBlogAdminData } from "./data";
import BlogDashboard from "./BlogDashboard";

export const metadata: Metadata = { title: "Blog" };

export default async function BlogAdminPage({ searchParams }: { searchParams: { new?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  let data: Awaited<ReturnType<typeof fetchBlogAdminData>> = null;
  let error: string | null = null;
  try {
    data = await fetchBlogAdminData();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  if (data) {
    return (
      <Page>
        <BlogDashboard initialData={data} openNew={searchParams.new === "1"} />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader title="Blog" meta="Posts live at xyra.dev/blog" />
      <Card>
        {error ? (
          <EmptyState title="Couldn't load posts" hint={<code className="font-mono text-[12px]">{error}</code>} />
        ) : (
          <>
            <EmptyState title="Site database isn't connected" hint="Add the site project's service-role key, then redeploy." />
            <Details label="How to fix" bare>
              <p className="text-[13px] text-ui-fg-2">
                Set <code className="font-mono text-[12px]">SUPABASE_SERVICE_ROLE_KEY</code> (Supabase → site project → Settings → API →
                service_role) in .env.local and Vercel, and run <code className="font-mono text-[12px]">supabase/setup.sql</code> so the{" "}
                <code className="font-mono text-[12px]">blog_posts</code> table exists.
              </p>
            </Details>
          </>
        )}
      </Card>
    </Page>
  );
}
