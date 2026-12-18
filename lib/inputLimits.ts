/** Caps and orbit-name rules for every text field. */
export const LIMITS = {
  firstName: 16,
  lastName: 16,
  /** First names longer than this show initials on orbit. */
  orbitFirst: 9,
  initials: 3,
  password: 64,
  passwordMin: 13,
  email: 80,
  phone: 16,
  profession: 40,
  company: 40,
  pronouns: 24,
  interests: 80,
  languages: 60,
  location: 48,
  handle: 80,
  search: 40,
  phrase: 48,
  qrCode: 32,
  linkedin: 80,
  introNote: 100,
  note: 300,
} as const;

export function clampField(value: string, max: number) {
  return value.slice(0, max);
}

export function derivedInitials(first: string, last: string) {
  const a = first.trim()[0] || '';
  const b = last.trim()[0] || '';
  return `${a}${b}`.toUpperCase().slice(0, LIMITS.initials);
}

export function nameNeedsInitials(first: string) {
  return first.trim().length > LIMITS.orbitFirst;
}

/** Orbit node label: first name, or initials when the first name is too long. */
export function orbitFirstLabel(firstName: string, initials?: string) {
  const first = (firstName || '').trim();
  if (!first) return initials?.trim() || '';
  if (first.length <= LIMITS.orbitFirst) return first;
  const tag = (initials || first.slice(0, 2)).trim().toUpperCase();
  return tag.slice(0, LIMITS.initials) || first.slice(0, LIMITS.orbitFirst);
}
