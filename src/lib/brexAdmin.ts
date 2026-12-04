// Server-only, read-only Brex client for the admin Finance tab.
//
// Plain fetch against the Brex REST API (no SDK). Uses a Brex USER TOKEN made
// in the Brex dashboard (Developer → Create token) with read-only scopes only:
//
//   BREX_API_TOKEN – accounts.cash.readonly, accounts.card.readonly,
//                    transactions.cash.readonly, transactions.card.readonly
//
// A user token dies after 90 days without a call; the daily finance-sync cron
// keeps it alive. Brex amounts are integer minor units (cents for USD).
//
// Host: Brex's current OpenAPI spec lists https://api.brex.com; older docs use
// https://platform.brexapis.com. We try the first and fall back to the second
// on a network error or 404, then stick with whichever answered.
// BREX_API_BASE overrides both (local mocks).
//
// Never import this in a client component.

const key = process.env.BREX_API_TOKEN || "";
const HOSTS = process.env.BREX_API_BASE ? [process.env.BREX_API_BASE] : ["https://api.brex.com", "https://platform.brexapis.com"];
let hostIndex = 0;

export const isBrexConfigured = key.length > 0;

export class BrexAdminError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type BrexMoney = { amount: number; currency?: string | null };
export type BrexPage<T> = { items: T[]; next_cursor?: string | null };

export type BrexCardTxn = {
  id: string;
  card_id?: string | null;
  description: string;
  amount: BrexMoney;
  initiated_at_date: string;
  posted_at_date: string;
  type?: string | null; // PURCHASE | REFUND | CHARGEBACK | REWARDS_CREDIT | COLLECTION | BNPL_FEE
  merchant?: { raw_descriptor: string; mcc: string; country: string } | null;
  expense_id?: string | null;
};

export type BrexCashTxn = {
  id: string;
  description: string;
  amount?: BrexMoney | null;
  initiated_at_date: string;
  posted_at_date: string;
  type?: string | null; // PAYMENT | CARD_COLLECTION | BOOK_TRANSFER | FEE | INTEREST | …
  transfer_id?: string | null;
};

export type BrexCashAccount = {
  id: string;
  name: string;
  status?: string | null;
  current_balance: BrexMoney;
  available_balance: BrexMoney;
  primary: boolean;
};

export type BrexCardAccount = {
  id: string;
  status?: string | null;
  current_balance?: BrexMoney | null;
  available_balance?: BrexMoney | null;
  account_limit?: BrexMoney | null;
};

type Params = Record<string, string | number | string[] | undefined>;

function toQuery(params: Params): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => q.append(`${k}[]`, x));
    else q.append(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

async function once(host: string, path: string, params: Params): Promise<Response> {
  return fetch(`${host}${path}${toQuery(params)}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    cache: "no-store",
  });
}

export async function brexGet<T>(path: string, params: Params = {}): Promise<T> {
  let res: Response | null = null;
  let netErr: unknown = null;
  for (let h = hostIndex; h < HOSTS.length; h++) {
    try {
      res = await once(HOSTS[h], path, params);
      if (res.status === 429) {
        const wait = Math.min(10, Number(res.headers.get("retry-after")) || 2);
        await new Promise((r) => setTimeout(r, wait * 1000));
        res = await once(HOSTS[h], path, params);
      }
      if (res.status === 404 && h < HOSTS.length - 1) continue; // wrong host, try the next
      hostIndex = h;
      break;
    } catch (e) {
      netErr = e;
      res = null;
    }
  }
  if (!res) throw new BrexAdminError(`${path}: couldn't reach Brex (${String(netErr)})`, 0);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const b = body as { message?: string; error?: string; error_description?: string };
    const why =
      res.status === 401 ? "the token was refused (expired after 90 days unused, or revoked): make a new one in Brex → Developer"
      : res.status === 403 ? "the token is missing a scope this needs"
      : b.message ?? b.error_description ?? b.error ?? `HTTP ${res.status}`;
    throw new BrexAdminError(`Brex ${path}: ${why}`, res.status);
  }
  return body as T;
}

/** Pages a Brex list endpoint (items + next_cursor) to the end, or maxPages × 100 rows. */
export async function brexListAll<T>(path: string, params: Params = {}, maxPages = 100): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const res = await brexGet<BrexPage<T>>(path, { ...params, limit: 100, cursor });
    rows.push(...(res.items ?? []));
    if (!res.next_cursor || (res.items ?? []).length === 0) return { rows, truncated: false };
    cursor = res.next_cursor;
  }
  return { rows, truncated: true };
}

export const brex = {
  cashAccounts: () => brexListAll<BrexCashAccount>("/v2/accounts/cash").then((r) => r.rows),
  cardAccounts: async () => {
    const res = await brexGet<BrexCardAccount[] | BrexPage<BrexCardAccount>>("/v2/accounts/card");
    return Array.isArray(res) ? res : res.items ?? [];
  },
  /** Settled card transactions; postedSince is an RFC 3339 date-time. */
  cardTransactions: (postedSince?: string) =>
    brexListAll<BrexCardTxn>("/v2/transactions/card/primary", { posted_at_start: postedSince, expand: ["expense_id"] }),
  cashTransactions: (accountId: string, postedSince?: string) =>
    brexListAll<BrexCashTxn>(`/v2/transactions/cash/${encodeURIComponent(accountId)}`, { posted_at_start: postedSince }),
};
