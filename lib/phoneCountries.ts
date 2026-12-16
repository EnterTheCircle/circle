export type PhoneCountry = {
  iso: string;
  name: string;
  dial: string;
  flag: string;
  /** Expected national digits, without the country code. */
  min: number;
  max: number;
};

/** US and India stay first. The rest is alphabetical for search. */
export const PHONE_COUNTRIES: PhoneCountry[] = [
  { iso: 'US', name: 'United States', dial: '1', flag: '🇺🇸', min: 10, max: 10 },
  { iso: 'IN', name: 'India', dial: '91', flag: '🇮🇳', min: 10, max: 10 },
  { iso: 'AU', name: 'Australia', dial: '61', flag: '🇦🇺', min: 9, max: 9 },
  { iso: 'BD', name: 'Bangladesh', dial: '880', flag: '🇧🇩', min: 10, max: 10 },
  { iso: 'BR', name: 'Brazil', dial: '55', flag: '🇧🇷', min: 10, max: 11 },
  { iso: 'CA', name: 'Canada', dial: '1', flag: '🇨🇦', min: 10, max: 10 },
  { iso: 'CN', name: 'China', dial: '86', flag: '🇨🇳', min: 11, max: 11 },
  { iso: 'FR', name: 'France', dial: '33', flag: '🇫🇷', min: 9, max: 9 },
  { iso: 'DE', name: 'Germany', dial: '49', flag: '🇩🇪', min: 10, max: 11 },
  { iso: 'HK', name: 'Hong Kong', dial: '852', flag: '🇭🇰', min: 8, max: 8 },
  { iso: 'ID', name: 'Indonesia', dial: '62', flag: '🇮🇩', min: 9, max: 12 },
  { iso: 'IE', name: 'Ireland', dial: '353', flag: '🇮🇪', min: 9, max: 9 },
  { iso: 'IL', name: 'Israel', dial: '972', flag: '🇮🇱', min: 8, max: 9 },
  { iso: 'IT', name: 'Italy', dial: '39', flag: '🇮🇹', min: 9, max: 10 },
  { iso: 'JP', name: 'Japan', dial: '81', flag: '🇯🇵', min: 10, max: 10 },
  { iso: 'KE', name: 'Kenya', dial: '254', flag: '🇰🇪', min: 9, max: 9 },
  { iso: 'MY', name: 'Malaysia', dial: '60', flag: '🇲🇾', min: 9, max: 10 },
  { iso: 'MX', name: 'Mexico', dial: '52', flag: '🇲🇽', min: 10, max: 10 },
  { iso: 'NP', name: 'Nepal', dial: '977', flag: '🇳🇵', min: 10, max: 10 },
  { iso: 'NL', name: 'Netherlands', dial: '31', flag: '🇳🇱', min: 9, max: 9 },
  { iso: 'NZ', name: 'New Zealand', dial: '64', flag: '🇳🇿', min: 8, max: 10 },
  { iso: 'NG', name: 'Nigeria', dial: '234', flag: '🇳🇬', min: 10, max: 10 },
  { iso: 'PK', name: 'Pakistan', dial: '92', flag: '🇵🇰', min: 10, max: 10 },
  { iso: 'PH', name: 'Philippines', dial: '63', flag: '🇵🇭', min: 10, max: 10 },
  { iso: 'QA', name: 'Qatar', dial: '974', flag: '🇶🇦', min: 8, max: 8 },
  { iso: 'SA', name: 'Saudi Arabia', dial: '966', flag: '🇸🇦', min: 9, max: 9 },
  { iso: 'SG', name: 'Singapore', dial: '65', flag: '🇸🇬', min: 8, max: 8 },
  { iso: 'ZA', name: 'South Africa', dial: '27', flag: '🇿🇦', min: 9, max: 9 },
  { iso: 'KR', name: 'South Korea', dial: '82', flag: '🇰🇷', min: 9, max: 10 },
  { iso: 'ES', name: 'Spain', dial: '34', flag: '🇪🇸', min: 9, max: 9 },
  { iso: 'LK', name: 'Sri Lanka', dial: '94', flag: '🇱🇰', min: 9, max: 9 },
  { iso: 'SE', name: 'Sweden', dial: '46', flag: '🇸🇪', min: 7, max: 10 },
  { iso: 'CH', name: 'Switzerland', dial: '41', flag: '🇨🇭', min: 9, max: 9 },
  { iso: 'AE', name: 'United Arab Emirates', dial: '971', flag: '🇦🇪', min: 9, max: 9 },
  { iso: 'GB', name: 'United Kingdom', dial: '44', flag: '🇬🇧', min: 10, max: 10 },
];

export const DEFAULT_PHONE_COUNTRY = PHONE_COUNTRIES[0];

const BY_ISO = new Map(PHONE_COUNTRIES.map((c) => [c.iso, c]));

/** Longest dial codes first so +1 does not steal +91. */
const BY_DIAL = [...PHONE_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

export function countryByIso(iso: string): PhoneCountry {
  return BY_ISO.get(iso) || DEFAULT_PHONE_COUNTRY;
}

export function matchDialCode(digits: string): PhoneCountry | null {
  const d = String(digits || '');
  for (const country of BY_DIAL) {
    if (d === country.dial || d.startsWith(country.dial)) return country;
  }
  return null;
}

export function searchCountries(query: string): PhoneCountry[] {
  const q = query.trim().toLowerCase().replace(/^\+/, '');
  if (!q) return PHONE_COUNTRIES;
  return PHONE_COUNTRIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.iso.toLowerCase().includes(q) ||
      c.dial.startsWith(q) ||
      `+${c.dial}`.includes(q)
  );
}
