import { LIMITS, clampField } from '@/lib/inputLimits';
import { canonicalPlace, isValidPlace } from '@/lib/places';
import { isShareablePhoto } from '@/lib/avatars';
import { validateDobIso } from '@/lib/dob';

/** Strip control chars / zero-width junk. */
export function scrubText(raw: string): string {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const NAME_OK = /^[\p{L}][\p{L}\p{M}'’.\- ]{0,30}$/u;
const ROLE_OK = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}&/'’.\-+# ]{0,48}$/u;
const HAS_URL = /https?:\/\/|www\.|mailto:|<|>|\{|\}|\[|\]/i;
const PROFANITY_LIGHT =
  /\b(fuck|shit|bitch|asshole|cunt|nigger|faggot|rape)\b/i;

function looksWeird(text: string): boolean {
  if (!text) return false;
  if (HAS_URL.test(text)) return true;
  if (PROFANITY_LIGHT.test(text)) return true;
  // Too many digits / symbols for a name/role
  const weird = (text.match(/[^A-Za-z\p{L}\p{M}\s'’.\-]/gu) || []).length;
  return weird > Math.max(2, Math.floor(text.length / 3));
}

export function sanitizeNamePart(raw: string, max = LIMITS.firstName): string {
  return clampField(scrubText(raw), max);
}

export function sanitizeOptionalLine(raw: string, max: number): string {
  return clampField(scrubText(raw), max);
}

export function sanitizeInterests(raw: string | string[]): string[] {
  const list = Array.isArray(raw)
    ? raw
    : String(raw || '')
        .split(',')
        .map((s) => s.trim());
  const out: string[] = [];
  for (const item of list) {
    const clean = sanitizeOptionalLine(item, 24);
    if (!clean || looksWeird(clean) || HAS_URL.test(clean)) continue;
    if (!out.includes(clean)) out.push(clean);
    if (out.length >= 8) break;
  }
  return out;
}

export type ProfileFieldInput = {
  firstName: string;
  lastName: string;
  location: string;
  profession: string;
  company?: string;
  pronouns?: string;
  interests?: string | string[];
  photo?: string | null;
  /** YYYY-MM-DD — required on signup / profile save. */
  dateOfBirth?: string;
};

export type ProfileFieldResult =
  | {
      ok: true;
      firstName: string;
      lastName: string;
      name: string;
      location: string;
      profession: string;
      company: string;
      pronouns: string;
      interests: string[];
      dateOfBirth: string;
      photo?: string;
    }
  | { ok: false; error: string };

/** Required: first, last, location, profession, date of birth. Optional: company, pronouns, interests. */
export function validateProfileFields(input: ProfileFieldInput): ProfileFieldResult {
  const firstName = sanitizeNamePart(input.firstName, LIMITS.firstName);
  const lastName = sanitizeNamePart(input.lastName, LIMITS.lastName);
  const location = sanitizeOptionalLine(input.location || '', LIMITS.location);
  const profession = sanitizeOptionalLine(input.profession || '', LIMITS.profession);
  const company = sanitizeOptionalLine(input.company || '', LIMITS.company);
  const pronouns = sanitizeOptionalLine(input.pronouns || '', LIMITS.pronouns);
  const interests = sanitizeInterests(input.interests || []);

  if (firstName.length < 1) return { ok: false, error: 'First name is required.' };
  if (lastName.length < 1) return { ok: false, error: 'Last name is required.' };
  if (!NAME_OK.test(firstName) || looksWeird(firstName)) {
    return { ok: false, error: 'Enter a real first name.' };
  }
  if (!NAME_OK.test(lastName) || looksWeird(lastName)) {
    return { ok: false, error: 'Enter a real last name.' };
  }
  if (location.length < 2) return { ok: false, error: 'Location is required.' };
  if (!isValidPlace(location)) {
    return { ok: false, error: 'Enter a real city or country.' };
  }
  if (profession.length < 2) return { ok: false, error: 'Profession is required.' };
  if (profession.toLowerCase() === 'member' || !ROLE_OK.test(profession) || looksWeird(profession)) {
    return { ok: false, error: 'Enter a real profession.' };
  }
  if (company && (looksWeird(company) || HAS_URL.test(company))) {
    return { ok: false, error: 'Company looks invalid.' };
  }
  if (pronouns && (HAS_URL.test(pronouns) || pronouns.length > LIMITS.pronouns)) {
    return { ok: false, error: 'Pronouns look invalid.' };
  }

  const dob = validateDobIso(String(input.dateOfBirth || ''));
  if (!dob.ok) return { ok: false, error: dob.error };

  let photo: string | undefined;
  if (input.photo != null && String(input.photo).trim()) {
    const p = String(input.photo).trim();
    if (!isShareablePhoto(p)) {
      return { ok: false, error: 'Photo couldn’t be saved. Try another image.' };
    }
    // ~6MB data URL ceiling (matches API body room)
    if (p.startsWith('data:image') && p.length > 6_500_000) {
      return { ok: false, error: 'Photo is too large. Try a smaller image.' };
    }
    photo = p;
  }

  return {
    ok: true,
    firstName,
    lastName,
    name: `${firstName} ${lastName}`.trim(),
    location: canonicalPlace(location),
    profession,
    company,
    pronouns,
    interests,
    dateOfBirth: dob.iso,
    photo,
  };
}
