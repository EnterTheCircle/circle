/** What Circle Pulse is allowed to be about. Shared by profile, signup, and chat. */

export const OPEN_TO_OPTIONS = [
  { id: 'Catch-up', label: 'Catch up', short: 'Catch-up', icon: 'chatbubble-ellipses-outline', chip: 'Plan catch up' },
  { id: 'Work', label: 'Work', short: 'Work', icon: 'construct-outline', chip: 'Work question' },
  { id: 'Job-referral', label: 'Job referral', short: 'Job referral', icon: 'briefcase-outline', chip: 'Job referral' },
  { id: 'Advice', label: 'Advice and mentorship', short: 'Advice', icon: 'bulb-outline', chip: 'Ask for advice' },
  { id: 'Invite', label: 'Invite', short: 'Invite', icon: 'calendar-outline', chip: 'Send an invite' },
  { id: 'Pitches', label: 'Pitches', short: 'Pitches', icon: 'megaphone-outline', chip: 'Pitch something' },
] as const;

export type OpenToChip = (typeof OPEN_TO_OPTIONS)[number]['id'];

/** Short ids stored in profile / thread `openTo` (comma-separated). */
export const OPEN_TO_CHIPS: OpenToChip[] = OPEN_TO_OPTIONS.map((o) => o.id);

/** Default receive topics. Advice, Invite, and Pitches stay off until turned on. */
export const OPEN_TO_DEFAULT = 'Catch-up, Work, Job-referral';

/**
 * Special receive mode: no topic gate in this Pulse.
 * Stored as `Open-floor` inside the openTo string alongside topic chips.
 */
export const OPEN_FLOOR_ID = 'Open-floor';
export const OPEN_FLOOR_LABEL = 'Open floor';
export const OPEN_FLOOR_HINT = 'Any topic is fine';

const CORE: OpenToChip[] = ['Catch-up', 'Work', 'Job-referral'];

const ALIASES: Record<string, OpenToChip> = {
  catch: 'Catch-up',
  'catch-up': 'Catch-up',
  'catch up': 'Catch-up',
  work: 'Work',
  'work-related': 'Work',
  'work related': 'Work',
  'job-referral': 'Job-referral',
  'job referral': 'Job-referral',
  referral: 'Job-referral',
  referrals: 'Job-referral',
  opportunities: 'Job-referral',
  opportunity: 'Job-referral',
  professional: 'Job-referral',
  intro: 'Job-referral',
  intros: 'Job-referral',
  advice: 'Advice',
  mentorship: 'Advice',
  mentor: 'Advice',
  'advice and mentorship': 'Advice',
  invite: 'Invite',
  invitation: 'Invite',
  invitations: 'Invite',
  event: 'Invite',
  events: 'Invite',
  'event invitations': 'Invite',
  pitches: 'Pitches',
  pitch: 'Pitches',
  'sales pitch': 'Pitches',
};

function topicFromToken(token: string): OpenToChip | null {
  const key = token.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!key || key === 'open-floor' || key === 'open floor') return null;
  if (ALIASES[key]) return ALIASES[key];
  const byId = OPEN_TO_OPTIONS.find(
    (o) => o.id.toLowerCase() === key || o.label.toLowerCase() === key || o.short.toLowerCase() === key
  );
  return byId?.id || null;
}

export function hasOpenFloor(raw?: string | null): boolean {
  return /\bopen[\s-]?floor\b/i.test(String(raw || ''));
}

export function openToLabel(id: string): string {
  if (id === OPEN_FLOOR_ID) return OPEN_FLOOR_LABEL;
  return OPEN_TO_OPTIONS.find((o) => o.id === id)?.label || id;
}

/** Topic chips only (Open floor is separate). Legacy Opportunities / Events still parse. */
export function parseOpenTo(raw?: string | null): OpenToChip[] {
  const text = String(raw || '')
    .replace(/open[\s-]?floor/gi, ' ')
    .trim();
  if (!text) return [...CORE];
  const hits = new Set<OpenToChip>();
  for (const part of text.split(/[,|/]+/)) {
    const id = topicFromToken(part);
    if (id) hits.add(id);
  }
  if (!hits.size) {
    const lower = text.toLowerCase();
    for (const [alias, id] of Object.entries(ALIASES)) {
      if (alias.length >= 4 && lower.includes(alias)) hits.add(id);
    }
  }
  return hits.size ? OPEN_TO_CHIPS.filter((c) => hits.has(c)) : [...CORE];
}

export function formatOpenTo(
  chips: string[],
  opts?: { openFloor?: boolean }
): string {
  const clean = OPEN_TO_CHIPS.filter((c) => chips.includes(c));
  const topics = (clean.length ? clean : CORE).join(', ');
  const floor = opts?.openFloor === true || chips.includes(OPEN_FLOOR_ID);
  return floor ? `${OPEN_FLOOR_ID}, ${topics}` : topics;
}

export function promptForChip(chip: string): string {
  switch (chip) {
    case 'Job-referral':
    case 'Opportunities':
      return 'Wanted to ask about a role. Open to a quick chat?';
    case 'Work':
      return 'Quick question about your work. Got a minute?';
    case 'Invite':
    case 'Events':
      return 'Something’s coming up. Want to join?';
    case 'Advice':
      return 'Could use some advice. Open to a quick question?';
    case 'Pitches':
      return 'I have something you might find useful. Open to a quick pitch?';
    default:
      return 'Hey, it’s been a while. Want to catch up?';
  }
}
