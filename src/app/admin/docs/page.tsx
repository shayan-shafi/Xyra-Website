export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { LoadError, NotConnected, Page, PageHeader } from "../_ui";
import { fetchDocsAdminData } from "./data";
import DocsDashboard from "./DocsDashboard";

export const metadata: Metadata = { title: "Docs" };

export default async function DocsAdminPage() {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  let data: Awaited<ReturnType<typeof fetchDocsAdminData>> = null;
  let error: string | null = null;
  try {
    data = await fetchDocsAdminData();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  if (data) {
    return (
      <Page>
        <DocsDashboard initialData={data} />
      </Page>
    );
  }
  return (
    <Page>
      <PageHeader title="Docs" meta="Pages live at docs.xyra.dev" />
      {error ? (
        <LoadError what="docs pages" error={error} />
      ) : (
        <NotConnected source="site">
          Set <code className="font-mono text-[12px]">SUPABASE_SERVICE_ROLE_KEY</code> and run{" "}
          <code className="font-mono text-[12px]">supabase/2026-12-10-docs-pages.sql</code> in the site project.
        </NotConnected>
      )}
    </Page>
  );
}
