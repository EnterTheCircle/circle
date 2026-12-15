/**
 * Short intro notes — ask why, bridge vouch, target thanks.
 * Kept tiny for push notifications and Intros list lines.
 */

export const INTRO_NOTE_MAX = 100;

const PROFANITY =
  /\b(fuck(?:ing|ed|er)?|shit(?:ty|hole)?|bitch(?:es|y)?|asshole|cunt|cock|dick|pussy|bastard|motherfuck(?:er|ing)?|nigg(?:a|er)|fag(?:got)?|retard(?:ed)?|whore|slut|rape(?:d|ist)?)\b/i;

const ATTACHMENT =
  /data:image\/|data:application\/|file:\/\/|content:\/\/|blob:|!\[[^\]]*\]\([^)]+\)|https?:\/\/\S+/i;

export function scrubIntroNote(raw: string): string {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, INTRO_NOTE_MAX);
}

export function validateIntroNote(
  raw: string,
  opts?: { required?: boolean }
): { ok: true; note: string } | { ok: false; error: string } {
  const note = scrubIntroNote(raw);
  if (!note) {
    if (opts?.required) return { ok: false, error: 'Add a short note.' };
    return { ok: true, note: '' };
  }
  if (ATTACHMENT.test(note)) {
    return { ok: false, error: 'Keep notes text-only — no links or attachments.' };
  }
  if (PROFANITY.test(note)) {
    return { ok: false, error: 'Keep it respectful — that language isn’t allowed.' };
  }
  return { ok: true, note };
}

/** One-line quote for Intros cards / notifications. */
export function quoteIntroNote(note?: string | null): string {
  const n = scrubIntroNote(note || '');
  if (!n) return '';
  return `“${n}”`;
}

export type IntroNoteLine = { label: string; text: string };

/**
 * Notes visible to the current viewer.
 * Ask → everyone on the intro · Bridge vouch → requester + target (+ bridge) · Target thanks → bridge only.
 */
export function introNoteLines(
  item: {
    reason?: string;
    bridgeNote?: string;
    targetNote?: string;
    viewerRole?: string;
  },
  tab: 'received' | 'sent'
): IntroNoteLine[] {
  const lines: IntroNoteLine[] = [];
  const reason = scrubIntroNote(item.reason || '');
  const bridgeNote = scrubIntroNote(item.bridgeNote || '');
  const targetNote = scrubIntroNote(item.targetNote || '');
  const role = item.viewerRole || (tab === 'sent' ? 'requester' : undefined);

  if (reason) {
    lines.push({
      label: role === 'requester' || tab === 'sent' ? 'Your note' : 'Ask',
      text: reason,
    });
  }
  if (bridgeNote) {
    lines.push({
      label: role === 'bridge' ? 'Your note' : 'From bridge',
      text: bridgeNote,
    });
  }
  if (targetNote && role === 'bridge') {
    lines.push({ label: 'Thanks', text: targetNote });
  }
  if (targetNote && role === 'target') {
    lines.push({ label: 'Your note', text: targetNote });
  }
  return lines;
}
