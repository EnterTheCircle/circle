/**
 * Single founder identity — Surya Khanna (username suryakanna).
 * Never labeled "Founder" as a display name; badge is visual-only.
 * Live Circle membership comes from the API/Postgres path — not mockData.
 */

import { normalizePhone } from '@/lib/phoneFormat';

export const FOUNDER = {
  /** Legacy local-only id — real Postgres rows use server-issued ids. */
  id: 'user_surya_khanna',
  name: 'Surya Khanna',
  firstName: 'Surya',
  lastName: 'Khanna',
  username: 'suryakanna',
  /** Internal match only — never show as a UI placeholder or default. */
  phone: '9297861716',
  /** Internal only — not shown as a name in UI. */
  role: 'founder' as const,
} as const;

export function isFounderPhone(phone: string | null | undefined) {
  const digits = normalizePhone(phone || '');
  return digits === FOUNDER.phone || digits === `1${FOUNDER.phone}`;
}

export function isFounderUsername(username: string | null | undefined) {
  const u = (username || '').toLowerCase();
  return u === 'suryakanna' || u === 'suryakhanna' || u === 'founder';
}

export function isFounderUser(opts: {
  id?: string | null;
  phone?: string | null;
  username?: string | null;
  name?: string | null;
}) {
  if (opts.id === FOUNDER.id) return true;
  if (isFounderPhone(opts.phone)) return true;
  if (isFounderUsername(opts.username)) return true;
  const name = (opts.name || '').trim().toLowerCase();
  if (name === 'surya khanna' || name === 'suryakanna') return true;
  return false;
}

/** Resolve Surya from a live network list (API-backed Circle members). */
export function findSuryaPerson<
  T extends {
    id: string;
    username?: string | null;
    name?: string | null;
    firstName?: string | null;
    phone?: string | null;
  },
>(people: T[]): T | undefined {
  if (!people?.length) return undefined;
  return (
    people.find((p) =>
      isFounderUser({
        id: p.id,
        username: p.username,
        name: p.name,
        phone: p.phone,
      })
    ) ||
    people.find((p) => {
      const first = (p.firstName || '').toLowerCase();
      const full = (p.name || '').toLowerCase();
      return first === 'surya' && /khanna|kanna/.test(full);
    })
  );
}

/** Default password placeholder — user sets on first login via OTP reset. */
export const FOUNDER_MUST_SET_PASSWORD = true;
