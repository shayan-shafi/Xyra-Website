import { buildActivation, type ActionKind } from "../users/activation";
import type { Area, RetentionData, RetentionUser } from "./metrics";

// Synthetic RetentionData (fake people) for /admin/retention?demo=1, so the
// populated layout can be checked without the app database. Deterministic.

const H = 3_600_000;
const D = 24 * H;
const KINDS: (ActionKind | null)[] = ["board", "memory", "chat", "board", "connect", null, "memory", "reminder", "board", "note"];
const TOURS = ["completed", "skipped", "completed", "timed_out", "completed", "skipped", null] as const;
const AIS = ["Claude", null, "ChatGPT", null, "Claude", null, "Cursor", null];
const AREAS: Area[][] = [["work"], ["work", "health"], ["personal"], ["school"], ["work", "goals"], ["health", "personal"], []];

const FIRST = ["Maya", "Devon", "Priya", "Lee", "Noor", "Sam", "Ava", "Jonah", "Iris", "Theo", "Lena", "Omar", "Zoe", "Kai"];
const LAST = ["Chen", "Park", "Shah", "Novak", "Haddad", "Ortiz", "Brooks", "Reid", "Kim", "Grant", "Ruiz"];

export function sampleRetention(): RetentionData {
  const now = Date.now();
  let seed = 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const users: RetentionUser[] = [];
  for (let i = 0; i < 70; i++) {
    const ageDays = i < 6 ? 0.4 + i * 0.5 : 3 + i * 1.15;
    const t0 = now - ageDays * D;
    const kind = KINDS[i % KINDS.length];
    const keen = kind !== null && rnd() < 0.7;
    const days = kind === null ? [] : [0, ...Array.from({ length: 60 }, (_, d) => d + 1).filter((d) => d < ageDays && rnd() < (keen ? 0.5 / Math.sqrt(d) + 0.05 : 0.08))];
    const firstAt = kind ? Math.min(now - 60_000, t0 + (1 + rnd() * 25) * 60_000 * (i % 6 === 0 ? 30 : 1)) : null;
    const activity = [...(firstAt ? [firstAt] : []), ...days.slice(1).map((d) => t0 + d * D + (2 + rnd() * 10) * H)].filter((t) => t < now);
    const ai = kind ? AIS[i % AIS.length] : null;
    const tour = TOURS[i % TOURS.length];
    const activeDays = Array.from(new Set(activity.map((t) => Math.floor((t - t0) / D)))).sort((a, b) => a - b);
    const hours72 = Array.from(new Set(activity.map((t) => Math.floor((t - t0) / H)).filter((h) => h < 72))).sort((a, b) => a - b);
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`;
    users.push({
      id: `demo-${i}`,
      email: `${FIRST[i % FIRST.length].toLowerCase()}${i}@example.org`,
      name,
      internal: false,
      signedUpAt: new Date(t0).toISOString(),
      ageHours: ageDays * 24,
      hours72,
      activeDays,
      lastActiveAt: activity.length ? new Date(Math.max(...activity)).toISOString() : null,
      firstDumpMin: kind === "memory" || kind === "chat" ? 4 + rnd() * 30 : null,
      ms: {
        dump: kind === "memory" || kind === "chat" ? 0 : null,
        secondSession: hours72.length > 1 ? hours72[1] : null,
        secondBoard: kind === "board" && keen ? 20 : null,
        reminder: keen && rnd() < 0.5 ? 3 : null,
        reminder2: keen && rnd() < 0.3 ? 30 : null,
        nudgeReply: keen && rnd() < 0.3 ? 40 : null,
        facts3: keen ? 10 : null,
      },
      counts: { dashboards: kind === "board" ? 2 : 0, items: 4, messages: 6, reminders: 1, nudgesSent: 3, nudgesAnswered: keen ? 1 : 0, facts: keen ? 12 : 1, memoryMessages: 10 },
      factDays: keen ? [0, 1, 3, 8] : [0],
      pushEnabled: i % 3 !== 0,
      // Keen people import a pile on day one, then add a few most days.
      memDays: kind === null ? [] : [
        ...Array.from({ length: keen ? 15 + Math.round(rnd() * 60) : Math.round(rnd() * 8) }, () => 0),
        ...days.slice(1).flatMap((d) => Array.from({ length: keen ? 1 + Math.round(rnd() * 4) : 1 }, () => d)),
      ],
      surface30: {
        ai: ai && keen ? Math.round(rnd() * 12) : 0,
        phone: days.filter((d) => d > ageDays - 30).length > 0 && i % 2 === 0 ? 1 + Math.round(rnd() * 6) : 0,
        web: days.filter((d) => d > ageDays - 30).length > 0 && i % 3 === 0 ? 1 + Math.round(rnd() * 4) : 0,
        hand: days.filter((d) => d > ageDays - 30).length > 0 ? Math.round(rnd() * 5) : 0,
      },
      week1: {
        selfAdds: kind ? (keen ? 6 + Math.round(rnd() * 20) : Math.round(rnd() * 3)) : 0,
        aiAdds: ai ? (keen ? 3 + Math.round(rnd() * 10) : Math.round(rnd() * 2)) : 0,
        ais: ai ? (keen && rnd() < 0.4 ? 2 : 1) : 0,
        areas: kind ? (keen ? AREAS[i % AREAS.length] : AREAS[(i + 2) % AREAS.length].slice(0, 1)) : [],
      },
      act: buildActivation(
        null,
        {
          signupAt: new Date(t0).toISOString(),
          firsts: kind && firstAt ? { [kind]: firstAt } : {},
          activity,
          aiConnects: ai ? [{ name: ai, at: t0 + (0.3 + rnd() * 2) * D }] : [],
          activated: kind !== null && kind !== "connect",
          meta: tour ? { firstrun_outcome: tour } : {},
        },
        now,
      ),
    });
  }
  users.sort((a, b) => b.signedUpAt.localeCompare(a.signedUpAt));
  return { users, activationLive: false, generatedAt: new Date(now).toISOString() };
}
