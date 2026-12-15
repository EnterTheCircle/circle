import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Dimensions,
  Image,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';
import { Glyph } from '@/components/Glyph';
import {
  ME,
  Person,
  Degree,
  getEgoNetwork,
  getNeighbors,
  getPerson,
  isIdentityHidden,
  locationStateAbbr,
  privacyPublicLine,
} from '@/constants/mockData';
import { Colors, Fonts } from '@/constants/theme';
import { avatarSource } from '@/lib/avatars';
import { orbitFirstLabel } from '@/lib/inputLimits';
import {
  ORBIT_LAYER_RING,
  isKnownPathPerson,
  layerIsKnown,
  orbitRingColor,
} from '@/lib/orbitVisual';
/** Default canvas size (mobile / when no size prop). Computed at call time so web resize/phone layout stays correct. */
export function getDefaultGlobeSize() {
  const { width, height } = Dimensions.get('window');
  return Math.floor(Math.min(width - 24, Math.max(260, height * 0.5), 420));
}
/** @deprecated Prefer getDefaultGlobeSize() — kept for imports. */
export const DEFAULT_GLOBE_SIZE = getDefaultGlobeSize();
const FOV = 500;

export type DegreeFilter = 1 | 2 | 3 | 'all';

export const ZOOM_FOR_DEGREE: Record<1 | 2 | 3, number> = {
  1: 1.42,
  2: 1.1,
  3: 0.82,
};

/** Framing for the two product depths: Direct (1°) and In reach (1°+2°). */
export const WEB_ZOOM_FOR_DEGREE: Record<1 | 2 | 3, number> = {
  1: 1.06,
  2: 0.84,
  3: 0.84,
};

/** + / − snap targets — only 1st and 2nd matter on the orbit. */
export const RING_ZOOM = {
  direct: WEB_ZOOM_FOR_DEGREE[1],
  reach: WEB_ZOOM_FOR_DEGREE[2],
} as const;

export function degreeFromZoom(zoom: number): Degree {
  return zoom >= 0.95 ? 1 : 2;
}

/** Extra zoom past Direct so overlapping faces can be separated by pinch. */
export const ZOOM_INSPECT = 1.52;

/** Snap continuous zoom onto Direct / In reach — keep inspect zoom when user pinched in. */
export function snapZoomToRing(zoom: number): number {
  if (zoom > RING_ZOOM.direct + 0.06) return Math.min(ZOOM_INSPECT, zoom);
  return degreeFromZoom(zoom) === 1 ? RING_ZOOM.direct : RING_ZOOM.reach;
}

export function stepRingZoom(zoom: number, direction: 'in' | 'out'): number {
  if (direction === 'out') return RING_ZOOM.reach;
  // Second + tap from Direct → inspect for dense clusters
  if (zoom >= RING_ZOOM.direct - 0.01) return ZOOM_INSPECT;
  return RING_ZOOM.direct;
}

export function filterToMaxDegree(f: DegreeFilter): Degree {
  return f === 'all' ? 3 : f;
}

type Vec3 = { x: number; y: number; z: number };

type ClusterMeta = {
  count: number;
  viaId: string;
  viaName: string;
  memberIds: string[];
};

type GlobeNode = {
  person: Person;
  ring: 1 | 2 | 3;
  radius: number;
  baseAngle: number;
  orbitSpeed: number;
  tilt: Vec3; // rx, ry, rz stored as x,y,z
  baseSize: number;
  anonymous?: boolean;
  /** Empty seat — show + invite affordance so orbits never look bare. */
  emptySlot?: boolean;
  /** Collapsed long-tail: “+N via Name”. */
  cluster?: ClusterMeta;
  viaId?: string;
  phase: number;
};

/** Prefer verified, named, useful professions — keep the orbit signal-rich. */
function rankPerson(p: Person): number {
  let s = 0;
  if (p.verified) s += 4;
  if (!p.confidential) s += 3;
  if (p.photo) s += 1;
  if (p.category) s += 1;
  if (/lawyer|founder|designer|engineer|investor|coach|physician|chef|stylist/i.test(p.profession)) {
    s += 2;
  }
  s += (hash(p.id) % 7) * 0.01;
  return s;
}

function clusterPerson(viaId: string, viaName: string, members: Person[]): Person {
  const count = members.length;
  const knownPath =
    isKnownPathPerson({ viaId, degree: 2 }) || members.some((m) => isKnownPathPerson(m));
  return {
    id: `cluster-${viaId}`,
    name: knownPath ? `+${count} via ${viaName}` : `+${count} more`,
    firstName: `+${count}`,
    profession: knownPath ? `via ${viaName}` : 'In reach',
    location: '',
    interests: [],
    bio: knownPath
      ? `${count} more people through ${viaName}. Tap to expand.`
      : `${count} more in reach. Tap to expand.`,
    degree: 2,
    // Never paint aggregates as Direct Circle — gray Known styling.
    layer: 'known',
    via: knownPath ? viaName : undefined,
    viaId,
    color: '#D6B477',
    initials: `+${Math.min(count, 99)}`,
    photo: '',
  };
}

type Props = {
  maxDegree: Degree;
  zoom: number;
  onZoomChange: (z: number) => void;
  focusId: string;
  highlightId?: string | null;
  onFocusPerson: (p: Person) => void;
  onOpenProfile: (p: Person) => void;
  onResetView?: () => void;
  /** Hide overlay Reset / zoom so the parent can own the toolbar (web). */
  hideChrome?: boolean;
  /** Hide only In reach / Reset / My circle — parent can place them above the orbit. */
  hideTopChrome?: boolean;
  /** Pixel size of the square globe canvas. */
  size?: number;
  /** Force phone orbit metrics even on web (narrow phone browsers). */
  compact?: boolean;
  /** Called when user taps an empty + seat. */
  onInvite?: () => void;
  /** Live signed-in user for the center nucleus (name + photo). */
  mePerson?: Person;
  /** Show First 10k badge under the center label. */
  showFirst10k?: boolean;
};

function rotX(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
}
function rotY(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
}
function rotZ(v: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
}

function orbitPoint(angle: number, radius: number, tilt: Vec3): Vec3 {
  let v: Vec3 = { x: Math.cos(angle) * radius, y: 0, z: Math.sin(angle) * radius };
  v = rotX(v, tilt.x);
  v = rotY(v, tilt.y);
  v = rotZ(v, tilt.z);
  return v;
}

function camRotate(v: Vec3, yaw: number, pitch: number): Vec3 {
  return rotX(rotY(v, yaw), pitch);
}

function project(v: Vec3, zoom: number, size: number) {
  const cx = size / 2;
  const cy = size / 2;
  const scale = FOV / (FOV / zoom + v.z + size * 0.2);
  return {
    x: cx + v.x * scale,
    y: cy + v.y * scale,
    scale,
    depth: v.z,
  };
}

function stableSort(people: Person[]) {
  return [...people].sort((a, b) => a.id.localeCompare(b.id));
}

function hash(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function emptyPerson(id: string, degree: Degree): Person {
  return {
    id,
    name: 'Invite',
    firstName: 'Invite',
    profession: 'Open seat',
    location: '',
    interests: [],
    bio: '',
    degree,
    color: '#64748B',
    initials: '+',
    photo: '',
  };
}

/** Shared orbit geometry — tilted depth plane (closer = bigger/brighter). */
const ORBIT_TILT = {
  1: { x: 0.58, y: 0.22, z: 0.1 },
  2: { x: -0.62, y: 0.78, z: -0.22 },
  3: { x: 0.3, y: -0.9, z: 0.38 },
} as const;
/** Fill more of the canvas — larger rings, less empty top/bottom margin. */
const ORBIT_RING = { a: 0.42, b: 0.54, c: 0.64 } as const;

/** Depth cue 0..1 from world.z — front of the tilted plane ≈ 1. */
function depthCue(worldZ: number, size: number) {
  const norm = Math.max(-1, Math.min(1, -worldZ / (size * 0.42)));
  return (norm + 1) / 2;
}

const LAYER_RING = ORBIT_LAYER_RING;

function layerRingColor(
  person: { layer?: string; degree?: number; viaId?: string },
  hot: boolean,
  fallback: string,
  opts?: { cluster?: boolean }
) {
  return orbitRingColor(person, {
    hot,
    cluster: opts?.cluster,
    hotColor: Colors.accent,
    fallback,
  });
}

/** Tiny angular kick — keep even spacing; avoid bunching. */
function angleJitter(id: string, amp = 0.018) {
  return ((hash(id) % 17) - 8) * amp;
}

function radiusJitter(id: string, size: number, amp = 0.006) {
  return ((hash(id) % 9) - 4) * amp * size;
}

const CAP_DIRECT = 10;
const CAP_SECOND_FACES = 12;
const CAP_PER_VIA = 2;
const CAP_EXPANDED_VIA = 8;

function pickDirect(people: Person[], compact: boolean): Person[] {
  const cap = compact ? 8 : CAP_DIRECT;
  return [...people].sort((a, b) => rankPerson(b) - rankPerson(a)).slice(0, cap);
}

/** Round-robin faces across vias, then collapse leftovers into +N clusters. */
function seatSecondDegree(
  people: Person[],
  expandedVia: string | null,
  compact: boolean
): { faces: Person[]; clusters: { viaId: string; viaName: string; members: Person[] }[] } {
  const faceCap = compact ? 10 : CAP_SECOND_FACES;
  const perVia = compact ? 2 : CAP_PER_VIA;

  const byVia = new Map<string, Person[]>();
  people.forEach((p) => {
    const key = p.viaId || '_open';
    const list = byVia.get(key) || [];
    list.push(p);
    byVia.set(key, list);
  });

  byVia.forEach((list, key) => {
    list.sort((a, b) => rankPerson(b) - rankPerson(a));
    byVia.set(key, list);
  });

  const faces: Person[] = [];
  const taken = new Set<string>();
  const viaKeys = [...byVia.keys()].sort((a, b) => a.localeCompare(b));

  // Always expand one mutual fully when user opened its cluster.
  if (expandedVia && byVia.has(expandedVia)) {
    const expanded = (byVia.get(expandedVia) || []).slice(0, CAP_EXPANDED_VIA);
    expanded.forEach((p) => {
      faces.push(p);
      taken.add(p.id);
    });
  }

  // Diversity pass — one (then two) from each via.
  for (let round = 0; round < perVia; round++) {
    for (const key of viaKeys) {
      if (faces.length >= faceCap) break;
      const candidate = (byVia.get(key) || []).find((p) => !taken.has(p.id));
      if (!candidate) continue;
      faces.push(candidate);
      taken.add(candidate.id);
    }
  }

  // Fill remaining seats with global rank.
  const leftoverRanked = people
    .filter((p) => !taken.has(p.id))
    .sort((a, b) => rankPerson(b) - rankPerson(a));
  for (const p of leftoverRanked) {
    if (faces.length >= faceCap) break;
    faces.push(p);
    taken.add(p.id);
  }

  const clusters: { viaId: string; viaName: string; members: Person[] }[] = [];
  for (const key of viaKeys) {
    if (key === expandedVia) continue;
    const members = (byVia.get(key) || []).filter((p) => !taken.has(p.id));
    if (members.length < 1) continue;
    // Single leftover can still sit as a face if we have room.
    if (members.length === 1 && faces.length < faceCap) {
      faces.push(members[0]);
      taken.add(members[0].id);
      continue;
    }
    if (members.length === 0) continue;
    const viaName =
      members[0].via || getPerson(key)?.firstName || (key === '_open' ? 'your circle' : 'mutual');
    clusters.push({ viaId: key, viaName, members });
  }

  return { faces, clusters };
}

/**
 * Directs around the focused person — live / Known network only (no mock PEOPLE).
 * When focusing someone else, replace the static ME stub with the live viewer
 * (`mePerson`) so the signed-in user's real photo/name show in their orbit.
 */
function directsForFocus(focusId: string, mePerson?: Person): Person[] {
  if (focusId === 'me') return getNeighbors('me');

  const seen = new Set<string>();
  const out: Person[] = [];
  const add = (p: Person | undefined) => {
    if (!p || p.id === focusId || seen.has(p.id)) return;
    seen.add(p.id);
    out.push(p);
  };

  getNeighbors(focusId).forEach(add);

  if (mePerson) {
    const withLiveYou = out.map((p) =>
      p.id === 'me' || p.id === mePerson.id
        ? { ...mePerson, id: mePerson.id || 'me', degree: 1 as const, layer: 'circle' as const }
        : p
    );
    if (!withLiveYou.some((p) => p.id === 'me' || p.id === mePerson.id)) {
      withLiveYou.unshift({
        ...mePerson,
        id: mePerson.id || 'me',
        degree: 1,
        layer: 'circle',
      });
    }
    return withLiveYou;
  }
  return out;
}

/** Second-degree people through one Direct, excluding the ego Direct ring. */
function secondDegreeThroughDirect(
  directId: string,
  focusId: string,
  directIds: Set<string>
): Person[] {
  const seen = new Set<string>();
  const out: Person[] = [];
  const add = (p: Person | undefined) => {
    if (!p || p.id === focusId || p.id === directId || directIds.has(p.id) || seen.has(p.id)) {
      return;
    }
    seen.add(p.id);
    out.push(p);
  };

  getNeighbors(directId).forEach(add);
  return out;
}

function buildNodes(
  focusId: string,
  size: number,
  compact = false,
  /** When true (me + In reach), place +N badges beside each Direct — never individual 2° faces. */
  showSecondBadges = true,
  mePerson?: Person
): GlobeNode[] {
  const first = directsForFocus(focusId, mePerson);
  const nodes: GlobeNode[] = [];
  const nodeScale = Math.max(0.92, Math.min(1.15, size / 480));

  const r1 = size * ORBIT_RING.a;
  const r3 = size * ORBIT_RING.c;
  const tilt1 = ORBIT_TILT[1];
  const tilt2 = ORBIT_TILT[2];
  const tilt3 = ORBIT_TILT[3];

  const firstPeople = pickDirect(first, compact);
  // Interleave people + empty invite seats around the full ring (no arc bunching).
  const emptyDirect = compact ? 4 : 6;
  const seats1 = Math.max(
    firstPeople.length + emptyDirect,
    Math.min(12, firstPeople.length + emptyDirect)
  );
  const directSeatCount = Math.max(seats1, 1);
  const directPeopleSeats: number[] = [];
  {
    const used = new Set<number>();
    const nPeople = firstPeople.length;
    for (let i = 0; i < nPeople; i++) {
      let seat =
        nPeople >= directSeatCount
          ? i
          : Math.floor((i * directSeatCount) / Math.max(nPeople, 1));
      seat = ((seat % directSeatCount) + directSeatCount) % directSeatCount;
      while (used.has(seat)) seat = (seat + 1) % directSeatCount;
      used.add(seat);
      directPeopleSeats.push(seat);
    }
  }

  const directIds = new Set(firstPeople.map((p) => p.id));
  const directAngles = new Map<string, number>();

  firstPeople.forEach((p, i) => {
    const seat = directPeopleSeats[i] ?? i;
    const baseAngle = (seat / directSeatCount) * Math.PI * 2 + angleJitter(p.id);
    directAngles.set(p.id, baseAngle);
    nodes.push({
      person: p,
      ring: 1,
      radius: r1 + radiusJitter(p.id, size),
      baseAngle,
      orbitSpeed: 0.045 + (hash(p.id) % 5) * 0.003,
      tilt: tilt1,
      baseSize: 34 * nodeScale,
      phase: hash(p.id) * 0.01,
      viaId: undefined,
    });
  });
  const takenSeats = new Set(directPeopleSeats);
  let emptyIdx = 0;
  for (let seat = 0; seat < directSeatCount; seat++) {
    if (takenSeats.has(seat)) continue;
    nodes.push({
      person: emptyPerson(`empty-1-${seat}`, 1),
      ring: 1,
      radius: r1,
      baseAngle: (seat / directSeatCount) * Math.PI * 2,
      orbitSpeed: 0.035,
      tilt: tilt1,
      baseSize: 32 * nodeScale,
      emptySlot: true,
      anonymous: true,
      phase: emptyIdx * 0.37,
    });
    emptyIdx += 1;
  }

  // Two-level model: collapse every Direct’s 2° into one +N badge near that Direct.
  // Never render individual second-degree faces on the overview.
  if (showSecondBadges) {
    firstPeople.forEach((direct) => {
      const members = secondDegreeThroughDirect(direct.id, focusId, directIds);
      if (members.length < 1) return;
      const baseAngle = (directAngles.get(direct.id) ?? 0) + 0.14;
      const person = clusterPerson(direct.id, direct.firstName, members);
      nodes.push({
        person,
        ring: 2,
        radius: r1 + size * 0.09,
        baseAngle,
        orbitSpeed: 0.045 + (hash(direct.id) % 5) * 0.003,
        tilt: tilt2,
        baseSize: 22 * nodeScale,
        phase: hash(direct.id) * 0.01,
        viaId: direct.id,
        cluster: {
          count: members.length,
          viaId: direct.id,
          viaName: direct.firstName,
          memberIds: members.map((m) => m.id),
        },
      });
    });
  }

  // Outer ring = invite seats only (not a 3rd-degree face ring).
  const seats3 = compact ? 4 : 5;
  for (let i = 0; i < seats3; i++) {
    nodes.push({
      person: emptyPerson(`empty-3-${i}`, 3),
      ring: 3,
      radius: r3,
      baseAngle: (i / seats3) * Math.PI * 2,
      orbitSpeed: 0.018 + (i % 3) * 0.004,
      tilt: tilt3,
      baseSize: 22 * nodeScale,
      emptySlot: true,
      anonymous: true,
      phase: i * 0.4,
    });
  }
  return nodes;
}

type LodLevel = 'far' | 'mid' | 'near';

function lodFromZoom(zoom: number): LodLevel {
  if (zoom < 0.84) return 'far';
  if (zoom < 0.98) return 'mid';
  return 'near';
}

/** Keep zoom between In reach (out) and inspect (pinch in past Direct). */
function clampZoom(z: number) {
  return Math.max(RING_ZOOM.reach - 0.02, Math.min(ZOOM_INSPECT, z));
}

const MIN_NODE_GAP = 12;
const MIN_HIT = 48;

type RingNode = {
  x: number;
  y: number;
  size: number;
  visible: boolean;
  ring: number;
  emptySlot?: boolean;
  asDot?: boolean;
  cluster?: unknown;
  person: { id: string };
  /** 0..1 front-of-plane cue for size / brightness. */
  depthCue?: number;
  depthOpacity?: number;
};

/**
 * Magnetic repulsion on each layer ring: push apart in angle-space, grow the
 * ring slightly when crowded, then re-project so nodes stay on the ellipse.
 */
function magneticSeparateOnRings<T extends RingNode>(
  nodes: T[],
  cx: number,
  cy: number,
  breathe = 0
): T[] {
  const out = nodes.map((n) => ({ ...n }));
  const byRing = new Map<number, number[]>();
  out.forEach((n, i) => {
    if (!n.visible) return;
    const list = byRing.get(n.ring) || [];
    list.push(i);
    byRing.set(n.ring, list);
  });

  byRing.forEach((idxs) => {
    type Polar = { i: number; ang: number; r: number; need: number; skip: boolean };
    const polars: Polar[] = idxs.map((i) => {
      const n = out[i];
      const dx = n.x - cx;
      const dy = n.y - cy;
      const r = Math.hypot(dx, dy) || 1;
      const skip = !!n.emptySlot || (!!n.asDot && !n.cluster);
      return {
        i,
        ang: Math.atan2(dy, dx),
        r,
        need: skip ? 0 : n.size * 0.52 + MIN_NODE_GAP * 0.5,
        skip,
      };
    });

    const active = polars.filter((p) => !p.skip);
    if (active.length < 2) {
      // Still apply breathe grow for visual settle.
      const grow = 1 + breathe * 0.045;
      polars.forEach((p) => {
        out[p.i].x = cx + Math.cos(p.ang) * p.r * grow;
        out[p.i].y = cy + Math.sin(p.ang) * p.r * grow;
      });
      return;
    }

    let ringR = active.reduce((s, p) => s + p.r, 0) / active.length;
    // Minimum chord length → required circumference; grow ring if packed.
    const minArc = active.reduce((s, p) => s + p.need * 2, 0);
    const needR = minArc / (Math.PI * 2);
    if (needR > ringR) ringR = ringR + (needR - ringR) * 0.85;
    ringR *= 1 + breathe * 0.05;

    // Soft angular repulsion (wrap-aware), several damping passes.
    for (let iter = 0; iter < 6; iter++) {
      const damp = 0.55 - iter * 0.05;
      for (let a = 0; a < active.length; a++) {
        for (let b = a + 1; b < active.length; b++) {
          const pa = active[a];
          const pb = active[b];
          let dAng = pb.ang - pa.ang;
          while (dAng > Math.PI) dAng -= Math.PI * 2;
          while (dAng < -Math.PI) dAng += Math.PI * 2;
          const chord = Math.abs(dAng) * ringR;
          const need = pa.need + pb.need;
          if (chord >= need) continue;
          const gap = need - chord;
          const pushAng = (gap / Math.max(ringR, 1)) * damp * 0.5;
          const sign = dAng >= 0 ? 1 : -1;
          pa.ang -= sign * pushAng;
          pb.ang += sign * pushAng;
        }
      }
    }

    // Re-seat everyone on the (possibly grown) ring.
    const rTarget = ringR;
    polars.forEach((p) => {
      const r = p.skip ? p.r * (1 + breathe * 0.03) : rTarget;
      out[p.i].x = cx + Math.cos(p.ang) * r;
      out[p.i].y = cy + Math.sin(p.ang) * r;
    });
  });

  return out;
}

/** Ease toward magnetic targets so nodes “settle” instead of popping. */
function settleToward<T extends RingNode>(
  targets: T[],
  prev: Map<string, { x: number; y: number }>,
  alpha: number
): T[] {
  return targets.map((n) => {
    const id = n.person.id;
    const p = prev.get(id);
    if (!p || !n.visible) {
      prev.set(id, { x: n.x, y: n.y });
      return n;
    }
    const x = p.x + (n.x - p.x) * alpha;
    const y = p.y + (n.y - p.y) * alpha;
    prev.set(id, { x, y });
    return { ...n, x, y };
  });
}

/** Keep rings large in frame; only ease in slightly at tight zoom. */
function radiusFitForZoom(zoom: number) {
  const fit = Math.min(1.12, 1.08 / Math.max(zoom, 0.85));
  if (degreeFromZoom(zoom) === 1) return Math.min(1.18, fit * 1.08);
  return fit;
}

function quadPath(x1: number, y1: number, x2: number, y2: number, bend: number) {
  const mx = (x1 + x2) / 2 + (y2 - y1) * bend;
  const my = (y1 + y2) / 2 - (x2 - x1) * bend;
  return `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;
}

export function NetworkGlobe({
  maxDegree,
  zoom,
  onZoomChange,
  focusId,
  highlightId,
  onFocusPerson,
  onOpenProfile,
  onResetView,
  hideChrome,
  hideTopChrome = false,
  size: sizeProp,
  compact = false,
  onInvite,
  mePerson,
  showFirst10k,
}: Props) {
  const size = sizeProp ?? getDefaultGlobeSize();
  const [tick, setTick] = useState(0);
  const [expandedVia, setExpandedVia] = useState<string | null>(null);
  // Base camera for the tilted depth plane; live values drift slowly below.
  const yaw = useRef(0.42);
  const pitch = useRef(0.68);
  const pinch0 = useRef<number | null>(null);
  const pinchZ = useRef(zoom);
  const zoomRef = useRef(zoom);
  const tRef = useRef(0);
  const mode = useRef<'none' | 'pinch'>('none');
  const guideCache = useRef<{ key: string; guides: any[] }>({ key: '', guides: [] });
  const settlePos = useRef(new Map<string, { x: number; y: number }>());
  const breatheRef = useRef(0);
  const layoutKeyRef = useRef('');
  zoomRef.current = zoom;

  const focus =
    focusId === 'me' && mePerson
      ? mePerson
      : getPerson(focusId) || mePerson || ME;
  // Overview (me + In reach): +N badges. Focused person / Direct zoom: directs only.
  const showSecondBadges = focusId === 'me' && degreeFromZoom(zoom) === 2;
  const baseNodes = useMemo(
    () => buildNodes(focusId, size, compact, showSecondBadges, mePerson),
    [focusId, size, compact, showSecondBadges, mePerson]
  );
  const lod = lodFromZoom(zoom);

  useEffect(() => {
    setExpandedVia(null);
  }, [focusId]);

  // Soft node drift + settle breathe via rAF (~30fps). Camera stays locked.
  useEffect(() => {
    let raf = 0;
    let alive = true;
    let active = AppState.currentState === 'active';
    let last = 0;
    const sub = AppState.addEventListener('change', (s) => {
      active = s === 'active';
    });
    const loop = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      if (!active) return;
      if (now - last < 32) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0.032);
      last = now;
      tRef.current += dt;
      if (breatheRef.current > 0.002) {
        breatheRef.current *= 0.9;
      } else {
        breatheRef.current = 0;
      }
      setTick((x) => x + 1);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      sub.remove();
      cancelAnimationFrame(raf);
    };
  }, []);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Pinch-only — one-finger drag never tilts or spins the camera.
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
        onPanResponderGrant: (e) => {
          if (e.nativeEvent.touches.length < 2) return;
          mode.current = 'pinch';
          const [a, b] = e.nativeEvent.touches;
          pinch0.current = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
          pinchZ.current = zoomRef.current;
        },
        onPanResponderMove: (e) => {
          const touches = e.nativeEvent.touches;
          if (touches.length < 2) return;
          mode.current = 'pinch';
          const [a, b] = touches;
          const d = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
          if (!pinch0.current || pinch0.current < 8) {
            pinch0.current = d;
            pinchZ.current = zoomRef.current;
          } else {
            onZoomChange(clampZoom(pinchZ.current * Math.pow(d / pinch0.current, 1.12)));
          }
        },
        onPanResponderRelease: () => {
          if (mode.current === 'pinch') {
            onZoomChange(snapZoomToRing(zoomRef.current));
          }
          pinch0.current = null;
          mode.current = 'none';
        },
      }),
    [onZoomChange]
  );

  const ringDepth = degreeFromZoom(zoom);

  void tick;
  const t = tRef.current;
  // Slow parallax — gentle yaw/pitch drift so the tilted plane feels alive.
  const yawLive = yaw.current + Math.sin(t * 0.07) * 0.16;
  const pitchLive = pitch.current + Math.cos(t * 0.055) * 0.05;
  const floatX = Math.sin(t * 0.048) * 1.4;
  const floatY = Math.cos(t * 0.038) * 1.1;
  // Lift so the foreshortened plane reads as a table, not a flat disc.
  const orbitLiftY = ringDepth === 1 ? -size * 0.04 : -size * 0.02;
  const cx = size / 2 + floatX;
  const cy = size / 2 + floatY + orbitLiftY;
  const breath = 1 + Math.sin(t * 0.95) * 0.028;
  const rFit = radiusFitForZoom(zoom);
  const coreSize = (48 + zoom * 12) * Math.max(0.9, size / 420) * breath * Math.min(1, rFit + 0.08);
  const pulse = (Math.sin(t * 1.15) + 1) / 2;
  const exclusion = coreSize * 0.7;

  // Path highlight set
  const pathIds = useMemo(() => {
    const s = new Set<string>([focusId]);
    if (!highlightId || highlightId === focusId) return s;
    s.add(highlightId);
    const p = getPerson(highlightId);
    if (p?.viaId) s.add(p.viaId);
    // if focused not me, still show via relative to graph
    if (focusId === 'me' && p?.degree === 1) s.add('me');
    if (focusId !== 'me') s.add(focusId);
    return s;
  }, [highlightId, focusId]);

  const projected = baseNodes.map((n) => {
    const angle = n.baseAngle + t * n.orbitSpeed * 0.85;
    const local = orbitPoint(angle, n.radius * rFit, n.tilt);
    // Soft micro float on the plane
    local.x += Math.sin(t * 0.12 + n.phase) * 0.55;
    local.y += Math.cos(t * 0.1 + n.phase) * 0.4;
    const world = camRotate(local, yawLive, pitchLive);
    const p = project(world, zoom, size);
    const x = p.x + floatX;
    const y = p.y + floatY + orbitLiftY;
    // Product depth is only Direct (1) vs In reach (2). Outer seats follow in-reach.
    const depthCap = Math.min(maxDegree, ringDepth) as Degree;
    const visible =
      n.ring === 1 ||
      (n.ring === 2 && depthCap >= 2) ||
      (n.ring === 3 && depthCap >= 2);

    const cue = depthCue(world.z, size);
    // Front of the tilted plane: larger + brighter. Back: smaller + quieter.
    const depthScale = 0.4 + cue * 0.95;
    let nodeSize = Math.max(10, n.baseSize * p.scale * depthScale);
    if (highlightId === n.person.id) nodeSize *= 1.12;

    const dist = Math.hypot(x - cx, y - cy);
    const occlude = Math.min(1, Math.max(0, 1 - dist / (exclusion + nodeSize * 0.5)) * 1.35);
    nodeSize *= 1 - occlude * 0.4;

    const onPath = pathIds.has(n.person.id) || (!!n.cluster && n.viaId && pathIds.has(n.viaId));
    // Only dim for an explicit path highlight — ego focus must keep Directs fully visible.
    const dim =
      !!highlightId &&
      !onPath &&
      n.person.id !== focusId &&
      !n.emptySlot &&
      !(n.cluster && n.viaId === focusId);

    // Zoom LOD — far view collapses outer faces to dots so the map stays readable.
    const asDot =
      !n.emptySlot &&
      !n.cluster &&
      ((lod === 'far' && n.ring >= 2 && cue < 0.45) ||
        (lod === 'far' && n.ring === 1 && world.z > 14 && cue < 0.35) ||
        (lod === 'mid' && n.ring === 2 && world.z > 22 && !onPath && cue < 0.4));

    if (asDot) nodeSize = Math.min(nodeSize, lod === 'far' ? 8 : 11);
    if (n.cluster) nodeSize = Math.max(nodeSize, lod === 'far' ? 18 : 26);

    const ringFade = n.ring === 1 ? 1 : n.ring === 2 ? 0.82 : 0.65;
    const depthOpacity = Math.min(1, ringFade * (0.22 + cue * 0.78));

    return {
      ...n,
      x,
      y,
      world,
      depth: world.z,
      depthCue: cue,
      size: Math.max(7, nodeSize),
      front: cue > 0.55,
      visible,
      occlude: 1 - occlude * 0.85,
      depthOpacity,
      onPath,
      dim: !!dim,
      asDot: !!asDot,
      zIndex: Math.round(10 + cue * 70),
    };
  });

  // Magnetic ring separation + soft settle (breathe when the seating changes).
  const layoutKey = `${focusId}|${expandedVia || ''}|${ringDepth}|${baseNodes.length}|${lod}`;
  if (layoutKeyRef.current !== layoutKey) {
    layoutKeyRef.current = layoutKey;
    breatheRef.current = 1;
  }
  const breathe = breatheRef.current;
  const magnet = magneticSeparateOnRings(projected, cx, cy, breathe);
  const laid = settleToward(magnet, settlePos.current, 0.22 + breathe * 0.35);
  const byId = Object.fromEntries(laid.map((n) => [n.person.id, n]));

  type Edge = {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    ring: number;
    hot: boolean;
    dim: boolean;
    o: number;
    bend: number;
  };
  const edges: Edge[] = [];

  const pathFocus = !!highlightId;
  laid.forEach((n) => {
    if (!n.visible || n.occlude < 0.12) return;
    const cue = n.depthCue ?? n.depthOpacity ?? 0.5;
    if (n.ring === 1) {
      const hot = !!(pathFocus && n.onPath);
      const ambient = pathFocus
        ? (n.dim ? 0.03 : 0.1) * n.occlude * (0.45 + cue * 0.55)
        : (n.dim ? 0.05 : 0.16 + cue * 0.22) * n.occlude;
      edges.push({
        x1: cx,
        y1: cy,
        x2: n.x,
        y2: n.y,
        ring: 1,
        hot,
        dim: n.dim,
        o: hot ? 0.95 * n.occlude : ambient,
        bend: 0.06 + (1 - cue) * 0.08,
      });
    }
    if (n.ring === 2 && !n.asDot) {
      const via =
        (n.viaId && byId[n.viaId]) ||
        laid.find((p) => p.ring === 1 && p.visible && p.front) ||
        laid.find((p) => p.ring === 1 && p.visible);
      if (via?.visible) {
        const hot = !!(pathFocus && n.onPath && via.onPath);
        if (pathFocus && !hot && !n.cluster) return;
        const viaCue = via.depthCue ?? via.depthOpacity ?? 0.5;
        const edgeCue = (cue + viaCue) / 2;
        const ambient =
          (n.dim ? 0.03 : n.cluster ? 0.12 : 0.1) *
          n.occlude *
          (n.depthOpacity ?? 1) *
          (0.4 + edgeCue * 0.6);
        edges.push({
          x1: via.x,
          y1: via.y,
          x2: n.x,
          y2: n.y,
          ring: 2,
          hot,
          dim: n.dim,
          o: hot ? 0.9 * n.occlude : ambient,
          bend: 0.1 + (1 - edgeCue) * 0.1,
        });
      }
    }
  });

  // Particle along highlighted path
  const particles: { x: number; y: number; o: number }[] = [];
  if (highlightId) {
    edges
      .filter((e) => e.hot)
      .forEach((e, ei) => {
        for (let k = 0; k < 3; k++) {
          const u = ((t * 0.35 + k * 0.33 + ei * 0.1) % 1);
          const mx = (e.x1 + e.x2) / 2 + (e.y2 - e.y1) * e.bend;
          const my = (e.y1 + e.y2) / 2 - (e.x2 - e.x1) * e.bend;
          // quadratic bezier
          const ox = (1 - u) * (1 - u) * e.x1 + 2 * (1 - u) * u * mx + u * u * e.x2;
          const oy = (1 - u) * (1 - u) * e.y1 + 2 * (1 - u) * u * my + u * u * e.y2;
          particles.push({ x: ox, y: oy, o: 0.55 });
        }
      });
  }

  const sorted = [...laid].sort((a, b) => b.depth - a.depth);
  // Only label the front-most confidential / cluster nodes — prevents stacked text.
  const confidentialLabelIds = new Set(
    sorted
      .filter((n) => n.visible && isIdentityHidden(n.person) && !n.asDot && n.occlude > 0.4)
      .sort((a, b) => a.depth - b.depth)
      .slice(0, 1)
      .map((n) => n.person.id)
  );
  const clusterLabelIds = new Set(
    sorted
      .filter((n) => n.visible && n.cluster && n.occlude > 0.35)
      .sort((a, b) => a.depth - b.depth)
      .slice(0, lod === 'far' ? 2 : 4)
      .map((n) => n.person.id)
  );

  // Orbit guide ellipses — resample with live parallax camera (coarse key).
  const guideKey = `${ringDepth}|${zoom.toFixed(2)}|${(yawLive * 6).toFixed(0)}|${(pitchLive * 8).toFixed(0)}|${size}`;
  if (guideCache.current.key !== guideKey) {
    guideCache.current = {
      key: guideKey,
      guides: (
        [
          {
            r: size * ORBIT_RING.a * rFit,
            tilt: ORBIT_TILT[1],
            show: true,
            color: 'rgba(52,211,153,0.34)',
            sw: 1.25,
            dash: undefined as string | undefined,
          },
          {
            r: size * ORBIT_RING.b * rFit,
            tilt: ORBIT_TILT[2],
            show: ringDepth >= 2,
            color: 'rgba(156,163,175,0.22)',
            sw: 1,
            dash: '5 7',
          },
          {
            r: size * ORBIT_RING.c * rFit,
            tilt: ORBIT_TILT[3],
            show: ringDepth >= 2,
            color: 'rgba(156,163,175,0.12)',
            sw: 0.85,
            dash: '3 8',
          },
        ] as const
      ).map((g) => {
        let minX = Infinity,
          maxX = -Infinity,
          minY = Infinity,
          maxY = -Infinity;
        for (let i = 0; i < 12; i++) {
          const local = orbitPoint((i / 12) * Math.PI * 2, g.r, g.tilt);
          const w = camRotate(local, yawLive, pitchLive);
          const pr = project(w, zoom, size);
          minX = Math.min(minX, pr.x);
          maxX = Math.max(maxX, pr.x);
          minY = Math.min(minY, pr.y);
          maxY = Math.max(maxY, pr.y);
        }
        return {
          ...g,
          baseEcx: (minX + maxX) / 2,
          baseEcy: (minY + maxY) / 2,
          rx: Math.max(6, (maxX - minX) / 2),
          ry: Math.max(5, (maxY - minY) / 2),
        };
      }),
    };
  }
  const guides = guideCache.current.guides.map((g) => ({
    ...g,
    ecx: g.baseEcx + floatX,
    ecy: g.baseEcy + floatY + orbitLiftY,
  }));

  const press = (person: Person) => {
    if (person.id === focusId) onOpenProfile(person);
    else onFocusPerson(person);
  };

  const pressNode = (n: (typeof laid)[number]) => {
    if (n.emptySlot) {
      onInvite?.();
      return;
    }
    if (n.cluster) {
      // +N badge → enter that Direct’s focused circle (two-level model).
      const via = getPerson(n.cluster.viaId);
      if (via) {
        onFocusPerson(via);
        onZoomChange(RING_ZOOM.direct);
      }
      return;
    }
    press(n.person);
  };

  const reset = () => {
    setExpandedVia(null);
    settlePos.current.clear();
    breatheRef.current = 1;
    onResetView?.();
    setTick((x) => x + 1);
  };

  return (
    <View style={[styles.wrap, { width: size, height: size }]} {...pan.panHandlers}>
      {/* SVG must not steal taps — nodes / core sit above as Pressables. */}
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="void" cx="50%" cy="45%" r="55%">
            <Stop offset="0%" stopColor="#D6B477" stopOpacity="0.16" />
            <Stop offset="40%" stopColor="#7EB8C9" stopOpacity="0.05" />
            <Stop offset="100%" stopColor="#0B0B0B" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="core" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#F4F0E8" stopOpacity="1" />
            <Stop offset="45%" stopColor="#D6B477" stopOpacity="0.4" />
            <Stop offset="100%" stopColor="#0B0B0B" stopOpacity="0" />
          </RadialGradient>
        </Defs>

        <Circle cx={cx} cy={cy} r={size * 0.48} fill="url(#void)" />

        {guides.map((g, i) =>
          g.show ? (
            <Ellipse
              key={`g-${i}`}
              cx={g.ecx}
              cy={g.ecy}
              rx={g.rx}
              ry={g.ry}
              stroke={g.color}
              strokeWidth={g.sw}
              strokeDasharray={g.dash}
              fill="none"
              opacity={highlightId ? 0.22 : 0.85}
            />
          ) : null
        )}

        {edges.map((e, i) => (
          <Path
            key={`e-${i}`}
            d={quadPath(e.x1, e.y1, e.x2, e.y2, e.bend)}
            stroke={e.hot ? Colors.accent : e.ring === 1 ? Colors.node1 : Colors.node3}
            strokeWidth={e.hot ? (e.ring === 1 ? 2.8 : 2.2) : e.ring === 1 ? 1.25 : 0.85}
            fill="none"
            opacity={e.o}
            strokeLinecap="round"
          />
        ))}

        {particles.map((p, i) => (
          <Circle key={`pt-${i}`} cx={p.x} cy={p.y} r={2.2} fill={Colors.accent} opacity={p.o} />
        ))}

        <Circle
          cx={cx}
          cy={cy}
          r={coreSize * (0.92 + pulse * 0.28)}
          stroke={Colors.accent}
          strokeWidth={1.5}
          fill="none"
          opacity={0.4 - pulse * 0.2}
        />
        <Circle
          cx={cx}
          cy={cy}
          r={coreSize * (1.15 + pulse * 0.4)}
          stroke={Colors.cyan}
          strokeWidth={1}
          fill="none"
          opacity={0.18 - pulse * 0.08}
        />
        <Circle cx={cx} cy={cy} r={coreSize * 0.82} fill="url(#core)" opacity={0.5 + pulse * 0.1} />
      </Svg>

      {sorted.map((n) => {
        if (!n.visible || n.occlude < 0.1) return null;
        const isEmpty = !!n.emptySlot;
        const isCluster = !!n.cluster;
        const identityHidden = !isCluster && !isEmpty && isIdentityHidden(n.person);
        const knownPath = !isEmpty && isKnownPathPerson(n.person);
        const isKnownNode = knownPath && !isCluster;
        const hot = !isEmpty && (highlightId === n.person.id || (isCluster && highlightId && n.cluster?.memberIds.includes(highlightId)));
        const ringColor = layerRingColor(
          n.person,
          !!hot,
          isCluster ? 'rgba(103,232,249,0.75)' : n.person.color,
          { cluster: isCluster }
        );
        const showViaLabel =
          isCluster &&
          !!(n.person.via || n.cluster?.viaName) &&
          (knownPath || isKnownPathPerson({ viaId: n.cluster?.viaId, degree: 2 }));
        // Known (soft-add) nodes stay visibly darker than mutual Circle members.
        const opacity = n.dim
          ? 0.12 * n.occlude * n.depthOpacity
          : isCluster
            ? (0.7 + n.depthOpacity * 0.25) * n.occlude
            : identityHidden
              ? 0.9 * n.occlude * Math.max(0.7, n.depthOpacity)
              : isKnownNode
                ? (0.28 + n.depthOpacity * 0.22) * n.occlude
                : isEmpty
                  ? (0.4 + n.depthOpacity * 0.28) * n.occlude
                  : n.asDot
                    ? (0.4 + n.depthOpacity * 0.4) * n.occlude
                    : (0.55 + n.depthOpacity * 0.4) * n.occlude +
                      (n.front && n.ring === 1 ? 0.12 : 0);

        const showLabel =
          !isEmpty &&
          !n.asDot &&
          (isCluster
            ? hot || clusterLabelIds.has(n.person.id)
            : identityHidden
              ? hot || confidentialLabelIds.has(n.person.id)
              : hot ||
                (n.ring === 1 && n.front && !highlightId && lod !== 'far' && n.occlude > 0.72));

        const draw = isCluster
          ? Math.max(n.size, lod === 'far' ? 22 : 30)
          : isEmpty
            ? Math.max(n.size * 1.18, 28)
            : identityHidden
              ? Math.max(n.size, 32)
              : n.asDot
                ? Math.max(7, Math.min(n.size, 11))
                : n.size;
        const hiddenLine = identityHidden ? privacyPublicLine(n.person) : '';
        const hiddenRegion = identityHidden ? locationStateAbbr(n.person.location) : null;
        const hit = Math.max(draw, isEmpty || n.asDot ? MIN_HIT - 4 : MIN_HIT);
        const nodeZ = Math.min(90, Math.max(1, n.zIndex + (isCluster ? 8 : 0)));

        return (
          <Pressable
            key={n.person.id}
            onPressIn={() => pressNode(n)}
            hitSlop={14}
            accessibilityRole="button"
            accessibilityLabel={n.person.firstName || n.person.name || 'Person'}
            style={{
              position: 'absolute',
              left: n.x - hit / 2,
              top: n.y - hit / 2,
              width: hit,
              height: hit,
              zIndex: nodeZ,
              alignItems: 'center',
              justifyContent: 'center',
              opacity,
            }}
          >
            <View
              pointerEvents="none"
              style={[
                styles.node,
                isEmpty && styles.emptyNode,
                isCluster && styles.clusterNode,
                n.asDot && styles.dotNode,
                {
                  width: draw,
                  height: draw,
                  borderRadius: draw / 2,
                  borderColor: isEmpty
                    ? 'transparent'
                    : identityHidden
                      ? 'rgba(226,232,240,0.55)'
                      : n.asDot
                        ? layerIsKnown(n.person)
                          ? 'rgba(156,163,175,0.55)'
                          : 'rgba(52,211,153,0.45)'
                        : ringColor,
                  borderWidth: isEmpty ? 0 : n.asDot ? 1.2 : isCluster ? 1.8 : identityHidden ? 1.6 : hot ? 2.4 : n.ring === 1 ? 2 : 1.2,
                  ...((Platform.OS === 'web' && isCluster) || isKnownNode
                    ? { borderStyle: 'dashed' as const }
                    : null),
                  backgroundColor: isEmpty
                    ? 'rgba(36, 32, 28, 0.35)'
                    : isCluster
                      ? 'rgba(8, 47, 73, 0.92)'
                      : identityHidden
                        ? '#1E1E2A'
                        : isKnownNode
                          ? 'rgba(18, 16, 14, 0.92)'
                          : n.asDot
                            ? n.person.color
                            : Colors.bgElevated,
                  shadowColor: hot
                    ? Colors.accent
                    : isCluster
                      ? Colors.accent
                      : layerIsKnown(n.person)
                        ? LAYER_RING.known
                        : LAYER_RING.circle,
                  shadowOpacity: isEmpty || n.asDot ? 0 : hot ? 0.75 : isKnownNode ? 0.08 : n.front ? 0.28 : 0.06,
                  shadowRadius: hot ? 12 : 6,
                  overflow: isEmpty ? 'visible' : 'hidden',
                },
              ]}
            >
              {isEmpty ? (
                <>
                  <Svg
                    width={draw}
                    height={draw}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  >
                    <Circle
                      cx={draw / 2}
                      cy={draw / 2}
                      r={Math.max(6, draw / 2 - 1.5)}
                      fill="none"
                      stroke="rgba(245, 236, 220, 0.42)"
                      strokeWidth={1.35}
                      strokeDasharray={`${Math.max(3, draw * 0.12)} ${Math.max(2.5, draw * 0.1)}`}
                      strokeLinecap="round"
                    />
                  </Svg>
                  <Text style={[styles.plusMark, { fontSize: Math.max(15, draw * 0.48) }]}>+</Text>
                </>
              ) : isCluster ? (
                <Text style={[styles.clusterMark, { fontSize: Math.max(11, draw * 0.36) }]}>
                  +{n.cluster!.count}
                </Text>
              ) : n.asDot ? null : identityHidden ? (
                <Text style={{ color: '#F8FAFC', fontSize: Math.max(14, draw * 0.4), fontWeight: '700' }}>
                  ?
                </Text>
              ) : (
                <>
                  <Image
                    source={avatarSource(n.person.photo)}
                    style={[styles.photo, isKnownNode && styles.photoKnown]}
                  />
                  {isKnownNode ? <View pointerEvents="none" style={styles.knownShade} /> : null}
                </>
              )}
            </View>
            {showLabel ? (
              <View style={styles.nodeLabelWrap} pointerEvents="none">
                <Text
                  style={[
                    styles.nodeName,
                    identityHidden && styles.nodeNameConfidential,
                    isCluster && styles.nodeNameCluster,
                    isKnownNode && styles.nodeNameKnown,
                  ]}
                  numberOfLines={isCluster ? 2 : identityHidden ? 2 : 1}
                >
                  {isCluster
                    ? showViaLabel
                      ? `via ${n.cluster!.viaName}`
                      : `+${n.cluster!.count} more`
                    : identityHidden
                      ? hiddenLine
                      : (() => {
                          const st =
                            n.person.showLocation === false
                              ? null
                              : locationStateAbbr(n.person.location);
                          const name = orbitFirstLabel(n.person.firstName, n.person.initials);
                          return st ? `${name} · ${st}` : name;
                        })()}
                </Text>
                {!isCluster && identityHidden && hiddenRegion ? (
                  <Text style={styles.nodeRole} numberOfLines={1}>
                    Identity hidden
                  </Text>
                ) : !isCluster && !identityHidden && isKnownNode ? (
                  <Text style={[styles.nodeRole, styles.nodeRoleKnown]} numberOfLines={1}>
                    Known
                  </Text>
                ) : !isCluster &&
                  !identityHidden &&
                  knownPath &&
                  n.ring >= 2 &&
                  n.person.via ? (
                  <Text style={styles.nodeRole} numberOfLines={1}>
                    via {n.person.via}
                  </Text>
                ) : !isCluster &&
                  !identityHidden &&
                  n.ring === 1 &&
                  n.person.showProfession !== false &&
                  n.person.profession ? (
                  <Text style={styles.nodeRole} numberOfLines={1}>
                    {n.person.profession}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </Pressable>
        );
      })}

      <Pressable
        onPressIn={() => press(focus)}
        style={[
          styles.node,
          styles.core,
          {
            left: cx - coreSize / 2,
            top: cy - coreSize / 2,
            width: coreSize,
            height: coreSize,
            borderRadius: coreSize / 2,
            zIndex: 200,
            shadowOpacity: 0.55 + pulse * 0.25,
            shadowRadius: 20 + pulse * 8,
          },
        ]}
      >
        <Image source={avatarSource(focus.photo)} style={styles.photo} pointerEvents="none" />
      </Pressable>

      <View style={[styles.centerLabel, { top: cy + coreSize / 2 + 8 }]} pointerEvents="none">
        <View style={styles.nameRow}>
          <Text style={styles.centerName}>{focus.firstName}</Text>
        </View>
      </View>

      {hideChrome ? null : (
        <>
          {hideTopChrome ? null : (
            <View style={styles.topControls}>
              {focusId !== 'me' || expandedVia ? (
                <Pressable
                  style={styles.chipBtn}
                  onPress={() => {
                    setExpandedVia(null);
                    if (focusId !== 'me') onFocusPerson(ME);
                  }}
                >
                  <Glyph name="home" size={13} color={Colors.accent} />
                  <Text style={styles.chipTxt}>My circle</Text>
                </Pressable>
              ) : (
                <View style={styles.depthChip}>
                  <Text style={styles.depthChipTxt}>{ringDepth === 1 ? 'Direct' : 'In reach'}</Text>
                </View>
              )}
              <Pressable style={styles.chipBtn} onPress={reset}>
                <Glyph name="locate" size={13} color={Colors.accent} />
                <Text style={[styles.chipTxt, { color: Colors.accent }]}>Reset</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.zoomControls}>
            <Pressable
              style={[styles.zoomBtn, ringDepth === 1 && styles.zoomBtnOn]}
              onPress={() => onZoomChange(stepRingZoom(zoom, 'in'))}
              accessibilityLabel="Direct"
            >
              <Glyph
                name="plus"
                size={18}
                color={ringDepth === 1 ? Colors.accent : Colors.text}
              />
            </Pressable>
            <Pressable
              style={[styles.zoomBtn, ringDepth === 2 && styles.zoomBtnOn]}
              onPress={() => onZoomChange(stepRingZoom(zoom, 'out'))}
              accessibilityLabel="In reach"
            >
              <Glyph
                name="minus"
                size={18}
                color={ringDepth === 2 ? Colors.accent : Colors.text}
              />
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'center', overflow: 'visible' },
  node: { overflow: 'hidden', backgroundColor: Colors.bgElevated, alignItems: 'center', justifyContent: 'center' },
  emptyNode: {
    backgroundColor: 'transparent',
  },
  clusterNode: {
    overflow: 'visible',
  },
  dotNode: {
    overflow: 'hidden',
  },
  plusMark: { color: 'rgba(245, 236, 220, 0.78)', fontWeight: '500' },
  clusterMark: { color: Colors.cyan, fontWeight: '800', letterSpacing: -0.3 },
  core: {
    position: 'absolute',
    borderColor: Colors.accent,
    borderWidth: 2.5,
    shadowColor: Colors.accent,
  },
  photo: { width: '100%', height: '100%', borderRadius: 999 },
  photoKnown: { opacity: 0.45 },
  knownShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 8, 6, 0.55)',
    borderRadius: 999,
  },
  nodeLabelWrap: {
    marginTop: 4,
    alignItems: 'center',
    width: 96,
  },
  nodeName: {
    color: 'rgba(245,236,220,0.92)',
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.1,
    width: 96,
    textAlign: 'center',
    textShadowColor: 'rgba(2,6,23,0.9)',
    textShadowRadius: 5,
  },
  nodeNameKnown: {
    color: 'rgba(168, 162, 158, 0.88)',
    fontFamily: Fonts.sansMedium,
  },
  nodeRole: {
    marginTop: 1,
    color: 'rgba(214,180,119,0.9)',
    fontFamily: Fonts.sansMedium,
    fontSize: 9,
    letterSpacing: 0.15,
    width: 96,
    textAlign: 'center',
  },
  nodeRoleKnown: {
    color: 'rgba(156, 163, 175, 0.85)',
    fontFamily: Fonts.sansSemi,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontSize: 8,
    textShadowColor: 'rgba(2,6,23,0.85)',
    textShadowRadius: 4,
  },
  nodeNameConfidential: {
    color: '#F8FAFC',
    fontSize: 10,
    width: 100,
    lineHeight: 12,
  },
  nodeNameCluster: {
    color: Colors.cyan,
    fontSize: 10,
    width: 96,
    lineHeight: 12,
  },
  centerLabel: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 220 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  centerName: { color: Colors.text, fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  topControls: {
    position: 'absolute',
    top: 6,
    left: 10,
    right: 10,
    zIndex: 90,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.5)',
  },
  chipTxt: { color: Colors.accent, fontSize: 12, fontWeight: '700' },
  depthChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.42)',
  },
  depthChipTxt: { color: Colors.accent, fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  zoomControls: { position: 'absolute', right: 14, bottom: 12, gap: 10, zIndex: 80 },
  zoomBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  zoomBtnOn: {
    borderColor: 'rgba(214, 180, 119, 0.65)',
    backgroundColor: Colors.accentSoft,
  },
});
