import data from '@/constants/data/usLocations.json';

export type UsState = { abbr: string; name: string; label: string };

const STATES = data.states as UsState[];
const CITIES = data.cities as string[];

/** Precomputed search index: lowercased label → original label */
const STATE_LABELS = STATES.map((s) => s.label);
const ALL: string[] = [
  ...STATE_LABELS,
  ...CITIES,
];

function norm(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Map "New York" / "NY" / "New York State" → "NY". */
export function usRegionToAbbr(region?: string | null): string | null {
  if (!region?.trim()) return null;
  const raw = region.trim();
  if (/^[A-Z]{2}$/i.test(raw)) {
    const abbr = raw.toUpperCase();
    return STATES.some((s) => s.abbr === abbr) ? abbr : null;
  }
  const n = norm(raw.replace(/\s+state$/i, ''));
  const hit = STATES.find(
    (s) => s.abbr.toLowerCase() === n || norm(s.name) === n || norm(s.label) === n
  );
  return hit?.abbr || null;
}

/**
 * Best US city label from reverse-geocode parts.
 * Prefers exact catalog hits like "Brooklyn, NY".
 */
export function resolveUsCityLabel(parts: {
  city?: string | null;
  subregion?: string | null;
  district?: string | null;
  region?: string | null;
  postalCode?: string | null;
}): string | null {
  const city = (parts.city || parts.subregion || parts.district || '').trim();
  const abbr = usRegionToAbbr(parts.region);
  if (city && abbr) {
    const labeled = `${city}, ${abbr}`;
    if (isKnownUsLocation(labeled)) return labeled;
    const hits = filterUsLocations(`${city}, ${abbr}`, 5);
    const preferred =
      hits.find((h) => h.endsWith(`, ${abbr}`) && norm(h).includes(norm(city))) ||
      hits.find((h) => h.endsWith(`, ${abbr}`)) ||
      hits[0];
    if (preferred) return preferred;
  }
  if (city) {
    const hits = filterUsLocations(city, 5);
    if (abbr) {
      const withAbbr = hits.find((h) => h.endsWith(`, ${abbr}`));
      if (withAbbr) return withAbbr;
    }
    if (hits[0]) return hits[0];
  }
  if (abbr) {
    const state = STATES.find((s) => s.abbr === abbr);
    if (state) return state.label;
  }
  return null;
}

/** Ranked typeahead matches for a query (US states + cities only). */
export function filterUsLocations(query: string, limit = 12): string[] {
  const q = norm(query);
  if (!q) {
    // Empty query: show a short starter set of major metros + states
    return [
      'New York, NY',
      'Los Angeles, CA',
      'Chicago, IL',
      'Houston, TX',
      'Phoenix, AZ',
      'Philadelphia, PA',
      'San Antonio, TX',
      'San Diego, CA',
      'Dallas, TX',
      'San Jose, CA',
      'Austin, TX',
      'California',
    ].slice(0, limit);
  }

  const starts: string[] = [];
  const includes: string[] = [];
  // Prefer state-name exact / prefix matches first
  for (const label of STATE_LABELS) {
    const n = norm(label);
    if (n === q || n.startsWith(q)) starts.push(label);
    else if (n.includes(q)) includes.push(label);
    if (starts.length >= limit) return starts.slice(0, limit);
  }

  for (const label of CITIES) {
    const n = norm(label);
    if (n.startsWith(q)) starts.push(label);
    else if (n.includes(q)) includes.push(label);
    if (starts.length >= limit) return starts.slice(0, limit);
  }

  const out = [...starts];
  for (const label of includes) {
    if (out.length >= limit) break;
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

/** True if value is an exact known US location (state or city label). */
export function isKnownUsLocation(value: string): boolean {
  const n = norm(value);
  if (!n) return false;
  if (/^[a-z]{2}$/.test(n) && STATES.some((s) => s.abbr.toLowerCase() === n)) return true;
  if (STATE_LABELS.some((s) => norm(s) === n)) return true;
  if (STATES.some((s) => norm(s.name) === n)) return true;
  return CITIES.some((c) => norm(c) === n);
}

/** Two-letter region for orbit labels — understands "California", "Los Angeles, CA", "CA". */
export function locationStateAbbr(location?: string | null): string | null {
  if (!location?.trim()) return null;
  const raw = location.trim();
  if (/^[A-Z]{2}$/i.test(raw)) {
    const abbr = raw.toUpperCase();
    return STATES.some((s) => s.abbr === abbr) ? abbr : raw.toUpperCase();
  }
  const n = norm(raw);
  const stateHit = STATES.find(
    (s) => s.abbr.toLowerCase() === n || norm(s.name) === n || norm(s.label) === n
  );
  if (stateHit) return stateHit.abbr;
  const parts = raw.split(/[,/|]+/).map((s) => s.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const token = parts[i];
    if (/^[A-Z]{2}$/i.test(token)) return token.toUpperCase();
    const tn = norm(token);
    const st = STATES.find((s) => s.abbr.toLowerCase() === tn || norm(s.name) === tn);
    if (st) return st.abbr;
  }
  const city = CITIES.find((c) => norm(c) === n);
  if (city) {
    const m = city.match(/,\s*([A-Z]{2})\s*$/);
    if (m) return m[1];
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const code = COUNTRY_CODE[norm(parts[i])];
    if (code) return code;
  }
  const trail = raw.match(/\b([A-Z]{2})\s*$/i);
  return trail ? trail[1].toUpperCase() : null;
}

/** Country names (as iOS / Android geocoders return them in English) → ISO 3166 alpha-2. */
const COUNTRY_CODE: Record<string, string> = {
  'united states': 'US', usa: 'US', canada: 'CA', mexico: 'MX', brazil: 'BR', argentina: 'AR',
  chile: 'CL', colombia: 'CO', peru: 'PE', venezuela: 'VE', ecuador: 'EC', uruguay: 'UY',
  'united kingdom': 'GB', uk: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', ireland: 'IE',
  france: 'FR', germany: 'DE', spain: 'ES', portugal: 'PT', italy: 'IT', netherlands: 'NL',
  belgium: 'BE', switzerland: 'CH', austria: 'AT', sweden: 'SE', norway: 'NO', denmark: 'DK',
  finland: 'FI', iceland: 'IS', poland: 'PL', czechia: 'CZ', 'czech republic': 'CZ',
  hungary: 'HU', romania: 'RO', greece: 'GR', turkey: 'TR', türkiye: 'TR', ukraine: 'UA',
  russia: 'RU', israel: 'IL', 'united arab emirates': 'AE', uae: 'AE', 'saudi arabia': 'SA',
  qatar: 'QA', kuwait: 'KW', bahrain: 'BH', oman: 'OM', egypt: 'EG', morocco: 'MA',
  nigeria: 'NG', kenya: 'KE', ghana: 'GH', ethiopia: 'ET', 'south africa': 'ZA',
  india: 'IN', pakistan: 'PK', bangladesh: 'BD', 'sri lanka': 'LK', nepal: 'NP',
  china: 'CN', 'hong kong': 'HK', taiwan: 'TW', japan: 'JP', 'south korea': 'KR', korea: 'KR',
  singapore: 'SG', malaysia: 'MY', indonesia: 'ID', thailand: 'TH', vietnam: 'VN',
  philippines: 'PH', australia: 'AU', 'new zealand': 'NZ',
};

export function usLocationCount() {
  return ALL.length;
}
