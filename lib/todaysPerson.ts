import type { Person } from '@/constants/mockData';
import type { ConnectionRecord } from '@/lib/circleLayers';

const DAY_MS = 24 * 60 * 60 * 1000;

export type TodaysPick = {
  person: Person;
  reason: string;
  daysSince: number;
};

function daySeed(d = new Date()): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/** Rotate through Known + Circle, preferring people not reached recently. */
export function pickTodaysPerson(
  people: Person[],
  records: ConnectionRecord[],
  now = Date.now()
): TodaysPick | null {
  if (!people.length) return null;
  const byId = new Map(records.map((r) => [r.personId, r]));
  const scored = people
    .filter((p) => p.id !== 'me' && !p.confidential)
    .map((p) => {
      const rec = byId.get(p.id);
      const last = rec?.lastReachedOutAt || rec?.metAt || 0;
      const days = last ? Math.floor((now - last) / DAY_MS) : 90;
      return { person: p, days, last };
    })
    .sort((a, b) => b.days - a.days);

  if (!scored.length) return null;
  const seed = daySeed();
  const pick = scored[seed % scored.length];
  const reason =
    pick.days >= 60
      ? `${pick.days}+ days quiet`
      : pick.days >= 14
        ? `${pick.days} days quiet`
        : pick.person.layer === 'known'
          ? 'Known. Meet up to add'
          : 'Say hi';

  return { person: pick.person, reason, daysSince: pick.days };
}
