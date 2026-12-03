export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../../../analytics/LoginForm";
import { ButtonLink, Page, PageHeader } from "../../../_ui";
import RecipientGroups from "./RecipientGroups";

export const metadata: Metadata = { title: "Recipient groups" };

export default function RecipientGroupsPage() {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  return (
    <Page>
      <PageHeader
        title="Recipient groups"
        meta="Saved send lists · loading one only fills Email Ops, it never sends"
        actions={
          <ButtonLink href="/admin/growth/email" size="sm">
            ← Email Ops
          </ButtonLink>
        }
      />
      <RecipientGroups />
    </Page>
  );
}
