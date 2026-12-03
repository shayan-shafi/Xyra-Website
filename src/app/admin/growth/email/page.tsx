export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../../analytics/LoginForm";
import { ButtonLink, Page, PageHeader, count } from "../../_ui";
import { fetchEmailOpsData } from "./data";
import EmailOps from "./EmailOps";

export const metadata: Metadata = { title: "Email Ops" };

export default async function EmailOpsPage() {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  const data = await fetchEmailOpsData();
  const sender = data.config.growthFromEmail.replace(/^.*<([^>]+)>.*$/, "$1");
  const tests = data.config.internalRecipients.length;

  return (
    <Page>
      <PageHeader
        title="Email Ops"
        meta={`Sends from ${sender} · tests go to ${tests ? count(tests, "team inbox", "team inboxes") : "no one yet"}`}
        actions={
          <ButtonLink href="/admin/growth/email/groups" size="sm">
            Manage groups
          </ButtonLink>
        }
      />
      <EmailOps data={data} />
    </Page>
  );
}
