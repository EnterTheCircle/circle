import {
  DEFAULT_PHONE_COUNTRY,
  countryByIso,
  matchDialCode,
  type PhoneCountry,
} from '@/lib/phoneCountries';

/** Digits only. Keeps country codes; does not assume a US number. */
export function phoneDigits(raw: string) {
  return String(raw || '').replace(/\D/g, '');
}

function nationalDigits(country: PhoneCountry, raw: string) {
  let d = phoneDigits(raw);
  if (country.dial === '91' && d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (country.dial === '1' && d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.startsWith(country.dial) && d.length > country.max) d = d.slice(country.dial.length);
  return d.slice(0, country.max);
}

/** US display mask, kept for older call sites. */
export function formatPhoneMask(raw: string) {
  let d = phoneDigits(raw);
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  d = d.slice(0, 10);
  if (d.length === 0) return '';
  if (d.length <= 3) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export function formatNationalNumber(country: PhoneCountry, raw: string) {
  const d = nationalDigits(country, raw);
  if (!d) return '';
  if (country.iso === 'US' || country.iso === 'CA') return formatPhoneMask(d);
  if (country.iso === 'IN' && d.length > 5) return `${d.slice(0, 5)} ${d.slice(5)}`;
  return d;
}

/**
 * E.164 for auth and SMS.
 * A leading + keeps the typed country. Bare 10-digit numbers stay US so
 * existing accounts still sign in.
 */
export function toE164(raw: string, fallbackIso = DEFAULT_PHONE_COUNTRY.iso) {
  const trimmed = String(raw || '').trim();
  const d = phoneDigits(trimmed);
  if (!d) return '';
  if (trimmed.startsWith('+')) {
    return d.length >= 8 && d.length <= 15 ? `+${d}` : '';
  }
  if (d.startsWith('00') && d.length > 10) {
    const rest = d.slice(2);
    return rest.length >= 8 && rest.length <= 15 ? `+${rest}` : '';
  }
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  if (d.length === 11 && d.startsWith('0') && /^[6-9]/.test(d.slice(1))) return `+91${d.slice(1)}`;
  if (d.length === 12 && d.startsWith('91') && /^[6-9]/.test(d.slice(2))) return `+${d}`;
  const fallback = countryByIso(fallbackIso);
  if (d.length >= fallback.min && d.length <= fallback.max) return `+${fallback.dial}${d}`;
  if (d.length >= 8 && d.length <= 15) return `+${d}`;
  return '';
}

export function parsePhoneValue(raw: string, fallbackIso = DEFAULT_PHONE_COUNTRY.iso) {
  const fallback = countryByIso(fallbackIso);
  const trimmed = String(raw || '').trim();
  const d = phoneDigits(trimmed);
  if (!d) {
    return { country: fallback, national: '', e164: '' };
  }
  if (trimmed.startsWith('+') || d.length > fallback.max) {
    const matched = matchDialCode(d);
    if (matched) {
      const national = nationalDigits(matched, d.slice(matched.dial.length));
      return {
        country: matched,
        national,
        e164: national ? `+${matched.dial}${national}` : `+${matched.dial}`,
      };
    }
  }
  const national = nationalDigits(fallback, d);
  return {
    country: fallback,
    national,
    e164: national.length >= fallback.min ? `+${fallback.dial}${national}` : '',
  };
}

export function composeE164(country: PhoneCountry, nationalRaw: string) {
  const national = nationalDigits(country, nationalRaw);
  if (national.length < country.min || national.length > country.max) return '';
  if (country.iso === 'IN' && !/^[6-9]/.test(national)) return '';
  return `+${country.dial}${national}`;
}

export function phoneLooksComplete(raw: string) {
  const e164 = toE164(raw);
  const d = phoneDigits(e164);
  return d.length >= 10 && d.length <= 15;
}

/** Normalize for storage / auth compare. Prefer full E.164 digits. */
export function normalizePhone(raw: string) {
  const e164 = toE164(raw);
  return e164 ? phoneDigits(e164) : phoneDigits(raw);
}
