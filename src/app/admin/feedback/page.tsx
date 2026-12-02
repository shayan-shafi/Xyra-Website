export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import {
  Card,
  EmptyState,
  NotConnected,
  Page,
  PageHeader,
  count,
} from "../_ui";
import { fetchFeedbackData } from "./data";
import FeedbackView from "./FeedbackView";

export const metadata: Metadata = { title: "Feedback" };

export default async function FeedbackPage() {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  let data: Awaited<ReturnType<typeof fetchFeedbackData>> = null;
  let error: string | null = null;
  try {
    data = await fetchFeedbackData();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const now = Date.now();

  return (
    <Page>
      <PageHeader
        title="Feedback"
        meta={data ? `From the app · ${count(data.counts.totalTickets, "ticket")} all time` : "From the app database"}
      />

      {error ? (
        <Card>
          <EmptyState title="Couldn't read the app database" hint={<code className="font-mono text-[12px]">{error}</code>} />
        </Card>
      ) : !data ? (
        <NotConnected source="app">
          Set <code className="font-mono text-[12px]">APP_SUPABASE_URL</code> and{" "}
          <code className="font-mono text-[12px]">APP_SUPABASE_SERVICE_ROLE_KEY</code> (Supabase → app project → Settings → API) in
          .env.local and Vercel. Server-only: never expose the key to the browser.
        </NotConnected>
      ) : (
        <FeedbackView data={data} now={now} />
      )}
    </Page>
  );
}
