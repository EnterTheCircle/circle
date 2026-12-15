/**
 * Shared orbit face language — NetworkGlobe nodes and list avatars must match.
 * Circle = mutual hard (green ring). Known = soft (gray dashed + dimmed photo).
 */

import { getPerson } from '@/constants/mockData';

export const ORBIT_LAYER_RING = {
  /** Emerald — Direct Circle only. */
  circle: '#34D399',
  /** Soft grey — Known / indirect. */
  known: '#77736D',
} as const;

export type OrbitLayerTone = 'circle' | 'known';

export function layerIsKnown(person: { layer?: string } | null | undefined): boolean {
  return person?.layer === 'known' || person?.layer === 'known_second';
}

/** Soft Known path — includes 2nd° reached through a Known bridge. */
export function isKnownPathPerson(
  person: { layer?: string; viaId?: string; degree?: number } | null | undefined
): boolean {
  if (!person) return false;
  if (layerIsKnown(person)) return true;
  if (!person.viaId) return false;
  return layerIsKnown(getPerson(person.viaId));
}

export function orbitLayerTone(
  person: { layer?: string; viaId?: string; degree?: number } | null | undefined
): OrbitLayerTone {
  return isKnownPathPerson(person) ? 'known' : 'circle';
}

export function orbitRingColor(
  person: { layer?: string; degree?: number; viaId?: string },
  opts?: { hot?: boolean; cluster?: boolean; hotColor?: string; fallback?: string }
): string {
  if (opts?.hot && opts.hotColor) return opts.hotColor;
  if (opts?.cluster) return ORBIT_LAYER_RING.known;
  if (isKnownPathPerson(person)) return ORBIT_LAYER_RING.known;
  if (person.layer === 'circle' || !person.layer) return ORBIT_LAYER_RING.circle;
  return opts?.fallback || ORBIT_LAYER_RING.circle;
}
