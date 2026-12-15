/**
 * Client-side Pulse safety checks (server re-checks — never trust the client alone).
 */

const PROFANITY =
  /\b(fuck(?:ing|ed|er)?|shit(?:ty|hole)?|bitch(?:es|y)?|asshole|cunt|cock|dick|pussy|bastard|motherfuck(?:er|ing)?|nigg(?:a|er)|fag(?:got)?|retard(?:ed)?|whore|slut|rape(?:d|ist)?|suck\s*my|go\s*to\s*hell)\b/i;

/** Attachment / media payloads — Pulse is text-only for now. */
const ATTACHMENT =
  /data:image\/|data:application\/|data:video\/|data:audio\/|file:\/\/|content:\/\/|blob:|!\[([^\]]*)\]\([^)]+\)|\[attachment\]|\b(sent\s+an?\s+)?attachment\b|\b(photo|image|video|file|document)\s+attached\b|\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z|heic|mov|mp4|avi)(\b|$)/i;

export function pulseProfanityHit(body: string): boolean {
  return PROFANITY.test(String(body || ''));
}

export function pulseAttachmentHit(body: string): boolean {
  const text = String(body || '');
  if (ATTACHMENT.test(text)) return true;
  // Long base64-looking blob
  if (/[A-Za-z0-9+/]{120,}={0,2}/.test(text.replace(/\s/g, ''))) return true;
  return false;
}

export function clientPulseSafety(body: string): { ok: true } | { ok: false; error: string } {
  if (pulseAttachmentHit(body)) {
    return { ok: false, error: 'Pulse is text only for now — no attachments.' };
  }
  if (pulseProfanityHit(body)) {
    return { ok: false, error: 'Keep it respectful — that language isn’t allowed on Pulse.' };
  }
  return { ok: true };
}
