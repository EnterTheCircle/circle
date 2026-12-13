/** What Circle notes are allowed to be about. Shared by profile + chat. */
export const OPEN_TO_CHIPS = ['Catch-up', 'Intros', 'Work'] as const;
export type OpenToChip = (typeof OPEN_TO_CHIPS)[number];

export function parseOpenTo(raw?: string | null): OpenToChip[] {
  const lower = String(raw || '').toLowerCase();
  const hits = OPEN_TO_CHIPS.filter((c) => lower.includes(c.toLowerCase()));
  return hits.length ? hits : ['Catch-up'];
}

export function formatOpenTo(chips: string[]): string {
  const clean = OPEN_TO_CHIPS.filter((c) => chips.includes(c));
  return (clean.length ? clean : ['Catch-up']).join(', ');
}

export function promptForChip(chip: string): string {
  switch (chip) {
    case 'Intros':
      return 'Would you intro me to someone in your Direct?';
    case 'Work':
      return 'Wanted to ask you something work-related.';
    default:
      return 'Hey — just catching up.';
  }
}
