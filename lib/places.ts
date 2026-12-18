import type { LocationGeocodedAddress } from 'expo-location';
import {
  filterUsLocations,
  isKnownUsLocation,
  resolveUsCityLabel,
  usRegionToAbbr,
} from '@/lib/usLocations';
import { LIMITS } from '@/lib/inputLimits';

export const PLACE_MAX = LIMITS.location;
const PLACE_OK = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,'’()\-]*$/u;
const HAS_URL = /https?:\/\/|www\.|mailto:|@/i;

export function normalizePlace(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .slice(0, PLACE_MAX);
}

/** Any real-looking city / region / country, worldwide. US catalog labels always pass. */
export function isValidPlace(value: string): boolean {
  const v = normalizePlace(value);
  if (v.length < 2) return false;
  if (isKnownUsLocation(v)) return true;
  return PLACE_OK.test(v) && /\p{L}{2}/u.test(v) && !HAS_URL.test(v);
}

/** Snap exact US catalog matches to their canonical label ("brooklyn, ny" → "Brooklyn, NY"). */
export function canonicalPlace(value: string): string {
  const v = normalizePlace(value);
  if (!v) return '';
  const hit = filterUsLocations(v, 1)[0];
  return hit && hit.toLowerCase() === v.toLowerCase() ? hit : v;
}

/** "Brooklyn, NY" in the US, "City, Country" everywhere else. */
export function placeFromGeocode(places: LocationGeocodedAddress[]): string | null {
  for (const p of places) {
    const cc = (p.isoCountryCode || '').toUpperCase();
    const city = (p.city || p.subregion || p.district || '').trim();
    const region = (p.region || '').trim();
    const country = (p.country || '').trim();
    if (cc === 'US' || (!cc && usRegionToAbbr(region))) {
      const us = resolveUsCityLabel({
        city: p.city,
        subregion: p.subregion,
        district: p.district,
        region: p.region,
        postalCode: p.postalCode,
      });
      if (us) return us;
    }
    const local = city || region;
    if (local && country && local.toLowerCase() !== country.toLowerCase()) {
      return normalizePlace(`${local}, ${country}`);
    }
    if (local || country) return normalizePlace(local || country);
  }
  return null;
}
