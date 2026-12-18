/** Server-side mirror of client profile validation (keep in sync with lib/profileFields.ts). */

const LIMITS = {
  firstName: 16,
  lastName: 16,
  profession: 40,
  company: 40,
  pronouns: 24,
  location: 48,
  interestsItem: 24,
  interestsMax: 8,
};

function scrubText(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(value, max) {
  return scrubText(value).slice(0, max);
}

const NAME_OK = /^[\p{L}][\p{L}\p{M}'’.\- ]{0,30}$/u;
const ROLE_OK = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}&/'’.\-+# ]{0,48}$/u;
const HAS_URL = /https?:\/\/|www\.|mailto:|<|>|\{|\}|\[|\]/i;
const PROFANITY_LIGHT =
  /\b(fuck|shit|bitch|asshole|cunt|nigger|faggot|rape)\b/i;

function looksWeird(text) {
  if (!text) return false;
  if (HAS_URL.test(text)) return true;
  if (PROFANITY_LIGHT.test(text)) return true;
  const weird = (text.match(/[^\p{L}\p{M}\s'’.\-0-9&#+]/gu) || []).length;
  return weird > Math.max(2, Math.floor(text.length / 3));
}

function sanitizeInterests(list) {
  const arr = Array.isArray(list) ? list : [];
  const out = [];
  for (const item of arr) {
    const clean = clamp(item, LIMITS.interestsItem);
    if (!clean || looksWeird(clean) || HAS_URL.test(clean)) continue;
    if (!out.includes(clean)) out.push(clean);
    if (out.length >= LIMITS.interestsMax) break;
  }
  return out;
}

/** Photos ride along in every network payload; new clients send ~512px JPEGs (<350k chars). */
const MAX_PHOTO_CHARS = 2_000_000;
const PHOTO_DATA_URL = /^data:image\/(jpeg|jpg|png|webp|heic|heif);base64,[A-Za-z0-9+/=\s]+$/;

function isShareablePhoto(photo) {
  if (!photo) return false;
  return String(photo).startsWith('data:image') || /^https?:\/\//i.test(String(photo));
}

/**
 * Validate / sanitize a profile PUT body.
 * Required when present: name (first+last), location, profession.
 * Optional: company, pronouns, interests, photo.
 */
export function sanitizeProfileBody(b = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
  const out = {};
  const errors = [];

  if (has('name')) {
    const parts = scrubText(b.name).split(/\s+/).filter(Boolean);
    const firstName = clamp(parts[0] || '', LIMITS.firstName);
    const lastName = clamp(parts.slice(1).join(' '), LIMITS.lastName);
    if (firstName.length < 1 || lastName.length < 1) {
      errors.push('First and last name are required.');
    } else if (!NAME_OK.test(firstName) || looksWeird(firstName)) {
      errors.push('Enter a real first name.');
    } else if (!NAME_OK.test(lastName) || looksWeird(lastName)) {
      errors.push('Enter a real last name.');
    } else {
      out.name = `${firstName} ${lastName}`.trim();
      out.firstName = firstName;
      out.lastName = lastName;
    }
  }

  if (has('location')) {
    const location = clamp(b.location, LIMITS.location);
    if (location.length < 2) errors.push('Location is required.');
    else if (HAS_URL.test(location)) errors.push('Location looks invalid.');
    else out.location = location;
  }

  if (has('profession')) {
    const profession = clamp(b.profession, LIMITS.profession);
    if (profession.length < 2 || profession.toLowerCase() === 'member') {
      errors.push('Profession is required.');
    } else if (!ROLE_OK.test(profession) || looksWeird(profession)) {
      errors.push('Enter a real profession.');
    } else out.profession = profession;
  }

  if (has('company')) {
    const company = clamp(b.company, LIMITS.company);
    if (company && (looksWeird(company) || HAS_URL.test(company))) {
      errors.push('Company looks invalid.');
    } else out.company = company;
  }

  if (has('pronouns')) {
    const pronouns = clamp(b.pronouns, LIMITS.pronouns);
    if (pronouns && HAS_URL.test(pronouns)) errors.push('Pronouns look invalid.');
    else out.pronouns = pronouns;
  }

  if (has('interests')) {
    out.interests = sanitizeInterests(b.interests);
  }

  if (has('photo')) {
    const photo = String(b.photo || '').trim();
    if (!photo) {
      out.photo = '';
    } else if (!isShareablePhoto(photo)) {
      errors.push('Photo couldn’t be saved. Try another image.');
    } else if (photo.startsWith('data:image') && photo.length > MAX_PHOTO_CHARS) {
      errors.push('Photo is too large. Try a smaller image.');
    } else if (photo.startsWith('data:') && !PHOTO_DATA_URL.test(photo)) {
      errors.push('Use a JPEG, PNG, or WebP photo.');
    } else if (!photo.startsWith('data:') && photo.length > 2048) {
      errors.push('Photo couldn’t be saved. Try another image.');
    } else {
      out.photo = photo;
    }
  }

  if (has('linkedinHandle') || has('linkedin_handle')) {
    out.linkedinHandle = clamp(b.linkedinHandle ?? b.linkedin_handle ?? '', 80).replace(
      /^@/,
      ''
    );
  }

  if (has('openTo') || has('open_to')) {
    out.openTo = scrubText(b.openTo ?? b.open_to ?? '').slice(0, 160);
  }

  if (has('bio')) {
    out.bio = clamp(b.bio, 240);
  }

  if (has('dateOfBirth') || has('date_of_birth') || has('dob')) {
    const raw = scrubText(b.dateOfBirth ?? b.date_of_birth ?? b.dob ?? '');
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (!m) {
      errors.push('Date of birth is required.');
    } else {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      const birth = new Date(Date.UTC(y, mo - 1, d));
      const valid =
        birth.getUTCFullYear() === y &&
        birth.getUTCMonth() === mo - 1 &&
        birth.getUTCDate() === d;
      if (!valid) {
        errors.push('Enter a valid date of birth.');
      } else {
        const now = new Date();
        let age = now.getUTCFullYear() - y;
        const hadBirthday =
          now.getUTCMonth() > mo - 1 ||
          (now.getUTCMonth() === mo - 1 && now.getUTCDate() >= d);
        if (!hadBirthday) age -= 1;
        if (age < 18) errors.push('You must be 18 or older to join Circle.');
        else if (age > 120) errors.push('Enter a valid date of birth.');
        else out.dateOfBirth = `${m[1]}-${m[2]}-${m[3]}`;
      }
    }
  }

  if (errors.length) return { ok: false, error: errors[0] };
  return { ok: true, fields: out };
}
