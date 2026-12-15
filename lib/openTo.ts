/** What Circle Pulse is allowed to be about. Shared by profile, signup, and chat. */

export const OPEN_TO_OPTIONS = [
  { id: 'Catch-up', label: 'Catch up', short: 'Catch-up', icon: 'chatbubble-ellipses-outline', chip: 'Plan catch up' },
  { id: 'Opportunities', label: 'Professional opportunities', short: 'Opportunities', icon: 'briefcase-outline', chip: 'Share opportunity' },
  { id: 'Work', label: 'Work-related discussions', short: 'Work', icon: 'construct-outline', chip: 'Work question' },
  { id: 'Events', label: 'Event invitations', short: 'Events', icon: 'calendar-outline', chip: 'Event invite' },
  { id: 'Advice', label: 'Advice and mentorship', short: 'Advice', icon: 'bulb-outline', chip: 'Ask for advice' },
] as const;

export type OpenToChip = (typeof OPEN_TO_OPTIONS)[number]['id'];

/** Short ids stored in profile `openTo` (comma-separated). */
export const OPEN_TO_CHIPS: OpenToChip[] = OPEN_TO_OPTIONS.map((o) => o.id);

const CORE: OpenToChip[] = ['Catch-up', 'Opportunities', 'Work'];

const ALIASES: Record<string, OpenToChip> = {
  catch: 'Catch-up',
  'catch-up': 'Catch-up',
  'catch up': 'Catch-up',
  opportunities: 'Opportunities',
  professional: 'Opportunities',
  opportunity: 'Opportunities',
  // Legacy "Intros" → opportunities (closest modern bucket)
  intro: 'Opportunities',
  intros: 'Opportunities',
  work: 'Work',
  'work-related': 'Work',
  event: 'Events',
  events: 'Events',
  invitation: 'Events',
  advice: 'Advice',
  mentorship: 'Advice',
  mentor: 'Advice',
};

export function openToLabel(id: string): string {
  return OPEN_TO_OPTIONS.find((o) => o.id === id)?.label || id;
}

export function parseOpenTo(raw?: string | null): OpenToChip[] {
  const lower = String(raw || '').toLowerCase();
  if (!lower.trim()) return [...CORE];
  const hits = new Set<OpenToChip>();
  for (const opt of OPEN_TO_OPTIONS) {
    if (lower.includes(opt.id.toLowerCase()) || lower.includes(opt.label.toLowerCase())) {
      hits.add(opt.id);
    }
  }
  // Alias scan for legacy / free-text profiles
  for (const [alias, id] of Object.entries(ALIASES)) {
    if (lower.includes(alias)) hits.add(id);
  }
  return hits.size ? OPEN_TO_CHIPS.filter((c) => hits.has(c)) : [...CORE];
}

export function formatOpenTo(chips: string[]): string {
  const clean = OPEN_TO_CHIPS.filter((c) => chips.includes(c));
  return (clean.length ? clean : CORE).join(', ');
}

export function promptForChip(chip: string): string {
  switch (chip) {
    case 'Opportunities':
      return 'Saw something that might be a fit — open to a quick Pulse?';
    case 'Work':
      return 'Wanted to ask you something work-related — got a minute?';
    case 'Events':
      return 'There’s something coming up — would you be open to it?';
    case 'Advice':
      return 'Could use a bit of advice — open to a quick question?';
    default:
      return 'Hey — been a while. Wanted to catch up.';
  }
}
