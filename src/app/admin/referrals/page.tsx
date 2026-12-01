export const dynamic = "force-dynamic";

import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import AdminNav from "@/components/AdminNav";
import { fetchReferralsData, type Person, type JoinRow } from "./data";

// /admin/referrals: friends' invite links, club/shared promo codes and trial
// codes, and who joined with each. All from the app's database (see data.ts).

const mono = "font-[family-name:var(--font-jetbrains)]";

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-5">
      <div className={`${mono} text-[10px] font-medium text-gray-400 uppercase tracking-[0.12em]`}>{label}</div>
      <div className="mt-1 text-3xl font-bold text-gray-900 tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-gray-400">{sub}</div>}
    </div>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="font-[family-name:var(--font-playfair)] text-lg text-gray-900 mb-1">{children}</h2>;
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="bg-white rounded-2xl border border-gray-200 p-6 mb-6">{children}</div>;
}

function Th({ children, right }: { children?: React.ReactNode; right?: boolean }) {
  return <th className={`pb-2 pr-4 ${mono} text-[10px] font-medium text-gray-400 uppercase tracking-[0.1em] ${right ? "text-right" : "text-left"}`}>{children}</th>;
}

function Td({ children, right, className = "" }: { children: React.ReactNode; right?: boolean; className?: string }) {
  return <td className={`py-2 pr-4 text-sm align-top text-gray-700 border-b border-gray-50 ${right ? "text-right tabular-nums" : ""} ${className}`}>{children}</td>;
}

function Who({ p }: { p: Person }) {
  return (
    <div>
      <span className="text-gray-900">{p.name || p.email}</span>
      {p.internal && <span className={`ml-1.5 ${mono} text-[9px] uppercase tracking-wider text-gray-400 border border-gray-200 rounded px-1`}>team</span>}
      {p.name && <div className="text-xs text-gray-400">{p.email}</div>}
    </div>
  );
}

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : "—";

const KIND: Record<JoinRow["kind"], string> = {
  friend: "bg-emerald-50 text-emerald-700 border-emerald-200",
  promo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  trial: "bg-amber-50 text-amber-700 border-amber-200",
};

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-gray-400 italic mt-3">{children}</p>;
}

export default async function ReferralsPage() {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  const data = await fetchReferralsData();

  return (
    <main className="min-h-screen bg-gray-50" style={{ fontFamily: "system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif" }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <AdminNav current="referrals" />
        <div className="mb-6">
          <h1 className="font-[family-name:var(--font-playfair)] text-3xl text-gray-900">Referrals</h1>
          <p className="font-[family-name:var(--font-eb-garamond)] text-base text-gray-500 mt-1">
            who&apos;s bringing who into xyra · friend invites (+50 memories), club and shared codes, trial codes · all time
          </p>
        </div>

        {!data ? (
          <Card>
            <p className="text-sm text-gray-600">
              Needs <code className="bg-gray-100 px-1 rounded">APP_SUPABASE_SERVICE_ROLE_KEY</code> to read the app&apos;s database.
            </p>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
              <StatCard label="Friends joined" value={data.friendJoins} sub="through someone's invite link" />
              <StatCard label="People who invited" value={data.inviters} sub="at least one friend joined" />
              <StatCard label="Invite links made" value={data.linksMade} sub="opened their invite page" />
              <StatCard label="Club / shared codes" value={data.promoJoins} sub="promo codes used" />
              <StatCard label="Trial codes" value={data.trialJoins} sub="days of unlimited" />
            </div>

            <Card>
              <H2>Top inviters</H2>
              <p className="text-xs text-gray-400 mb-4">Each person&apos;s own link is good for 10 friends. Their friends get 150 free memories instead of 100.</p>
              {data.inviterRows.length === 0 ? (
                <Empty>No friend has joined through an invite link yet.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead><tr><Th>Inviter</Th><Th>Code</Th><Th right>Joined</Th><Th right>Left</Th><Th>Last join</Th><Th>Friends</Th></tr></thead>
                    <tbody>
                      {data.inviterRows.map((r) => (
                        <tr key={r.code}>
                          <Td><Who p={r.person} /></Td>
                          <Td className={mono}>{r.code}</Td>
                          <Td right><span className="font-semibold text-gray-900">{r.joined}</span></Td>
                          <Td right>{r.left} of {r.maxUses}</Td>
                          <Td className="whitespace-nowrap text-xs text-gray-400">{fmtDate(r.lastJoinAt)}</Td>
                          <Td>{r.friends.map((f) => f.name || f.email).join(", ")}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <H2>Everyone who joined with a code</H2>
              <p className="text-xs text-gray-400 mb-4">Newest first. Friend = someone&apos;s invite link; promo = a club or shared code (FRIENDWEEK is one); trial = days of unlimited.</p>
              {data.joins.length === 0 ? (
                <Empty>No codes used yet.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead><tr><Th>When</Th><Th>Who joined</Th><Th>How</Th><Th>Via</Th><Th>Code</Th><Th>Gave them</Th></tr></thead>
                    <tbody>
                      {data.joins.map((j) => (
                        <tr key={`${j.kind}:${j.person.id}:${j.code}`}>
                          <Td className="whitespace-nowrap text-xs text-gray-400">{fmtDate(j.at)}</Td>
                          <Td><Who p={j.person} /></Td>
                          <Td><span className={`${mono} text-[10px] uppercase tracking-wider border rounded px-1.5 py-0.5 ${KIND[j.kind]}`}>{j.kind}</span></Td>
                          <Td>{j.via}</Td>
                          <Td className={mono}>{j.code}</Td>
                          <Td>{j.gives}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <H2>Shared codes</H2>
              <p className="text-xs text-gray-400 mb-4">Club and shared promo codes (extra free memories) and the older trial codes (days of unlimited through Stripe).</p>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead><tr><Th>Code</Th><Th>For</Th><Th>Gives</Th><Th right>Uses</Th><Th>Last used</Th><Th>Status</Th></tr></thead>
                  <tbody>
                    {data.codes.map((c) => (
                      <tr key={`${c.kind}:${c.code}`} className={c.active ? "" : "opacity-50"}>
                        <Td className={mono}>{c.code}</Td>
                        <Td>{c.label}</Td>
                        <Td>{c.gives}</Td>
                        <Td right><span className="font-semibold text-gray-900">{c.uses}</span>{c.cap != null && <span className="text-gray-400"> / {c.cap}</span>}</Td>
                        <Td className="whitespace-nowrap text-xs text-gray-400">{fmtDate(c.lastUsedAt)}</Td>
                        <Td className="text-xs">{c.active ? "on" : "off"}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {data.unclaimed.length > 0 && (
              <Card>
                <H2>Signed up with a code that didn&apos;t apply</H2>
                <p className="text-xs text-gray-400 mb-4">The account carried a code from an invite link, but no bonus was recorded. The reason is what the app was told.</p>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead><tr><Th>Joined</Th><Th>Who</Th><Th>Code</Th><Th>Why</Th></tr></thead>
                    <tbody>
                      {data.unclaimed.map((u) => (
                        <tr key={u.person.id}>
                          <Td className="whitespace-nowrap text-xs text-gray-400">{fmtDate(u.person.joinedAt)}</Td>
                          <Td><Who p={u.person} /></Td>
                          <Td className={mono}>{u.code}</Td>
                          <Td>{u.outcome}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </main>
  );
}
