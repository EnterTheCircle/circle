/** Date of birth helpers — stored as YYYY-MM-DD. Minimum age 18. */

export const MIN_AGE = 18;

export type DobParts = { month: string; day: string; year: string };

/** Accept YYYY-MM-DD or a longer timestamp and keep the calendar day. */
export function normalizeDobIso(raw?: string | null): string {
  const value = String(raw || '').trim();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  if (!m) return '';
  return dateFromIso(m[1]) ? m[1] : '';
}

export function parseDobIso(iso?: string | null): DobParts {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return { month: '', day: '', year: '' };
  return { year: m[1], month: m[2], day: m[3] };
}

export function composeDobIso(parts: DobParts): string {
  const y = String(parts.year || '').replace(/\D/g, '').slice(0, 4);
  const mo = String(parts.month || '').replace(/\D/g, '').slice(0, 2);
  const d = String(parts.day || '').replace(/\D/g, '').slice(0, 2);
  if (y.length !== 4 || !mo || !d) return '';
  const month = mo.padStart(2, '0');
  const day = d.padStart(2, '0');
  return `${y}-${month}-${day}`;
}

export function isoFromDate(d: Date): string {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

export function dateFromIso(iso?: string | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

/** Oldest allowed birth date (120 years). */
export function minDobDate(now = new Date()): Date {
  return new Date(now.getFullYear() - 120, now.getMonth(), now.getDate());
}

/** Youngest allowed birth date (exactly MIN_AGE today). */
export function maxDobDate(now = new Date()): Date {
  return new Date(now.getFullYear() - MIN_AGE, now.getMonth(), now.getDate());
}

/** Comfortable spinner start (~28 years old). */
export function defaultDobPickerDate(now = new Date()): Date {
  return new Date(now.getFullYear() - 28, now.getMonth(), now.getDate());
}

export function formatDobDisplay(iso?: string | null): string {
  const d = dateFromIso(iso);
  if (!d) return '';
  try {
    return d.toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return isoFromDate(d);
  }
}

export function ageFromIso(iso: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const birth = new Date(Date.UTC(y, mo - 1, d));
  if (
    birth.getUTCFullYear() !== y ||
    birth.getUTCMonth() !== mo - 1 ||
    birth.getUTCDate() !== d
  ) {
    return null;
  }
  let age = now.getUTCFullYear() - y;
  const hadBirthday =
    now.getUTCMonth() > mo - 1 ||
    (now.getUTCMonth() === mo - 1 && now.getUTCDate() >= d);
  if (!hadBirthday) age -= 1;
  return age;
}

export function validateDobIso(iso: string): { ok: true; iso: string } | { ok: false; error: string } {
  const clean = String(iso || '').trim();
  if (!clean) return { ok: false, error: 'Date of birth is required.' };
  const age = ageFromIso(clean);
  if (age == null) return { ok: false, error: 'Enter a valid date of birth.' };
  if (age < MIN_AGE) return { ok: false, error: `You must be ${MIN_AGE} or older to join Circle.` };
  if (age > 120) return { ok: false, error: 'Enter a valid date of birth.' };
  return { ok: true, iso: clean };
}
