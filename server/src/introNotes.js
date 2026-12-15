/** Short intro notes — keep in sync with lib/introNote.ts */

export const INTRO_NOTE_MAX = 100;

const PROFANITY =
  /\b(fuck(?:ing|ed|er)?|shit(?:ty|hole)?|bitch(?:es|y)?|asshole|cunt|cock|dick|pussy|bastard|motherfuck(?:er|ing)?|nigg(?:a|er)|fag(?:got)?|retard(?:ed)?|whore|slut|rape(?:d|ist)?)\b/i;

const ATTACHMENT =
  /data:image\/|data:application\/|file:\/\/|content:\/\/|blob:|!\[[^\]]*\]\([^)]+\)|https?:\/\/\S+/i;

export function scrubIntroNote(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, INTRO_NOTE_MAX);
}

export function validateIntroNote(raw, { required = false } = {}) {
  const note = scrubIntroNote(raw);
  if (!note) {
    if (required) return { ok: false, error: 'Add a short note.' };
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
