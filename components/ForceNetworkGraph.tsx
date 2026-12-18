/**
 * Living force-directed orbit — pinch-zoom + drag bubbles to rearrange.
 * Camera stays locked on you (or the drilled Direct) so the constellation
 * can’t be shoved off-screen; denser orbits stay readable with upright labels.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Image,
  GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import {
  ME,
  Person,
  activeCircle,
  getPerson,
  isIdentityHidden,
  locationStateAbbr,
  privacyPublicLine,
} from '@/constants/mockData';
import { Colors, Fonts } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { avatarSource } from '@/lib/avatars';
import { orbitFirstLabel } from '@/lib/inputLimits';
import { isKnownPathPerson, layerIsKnown, ORBIT_LAYER_RING } from '@/lib/orbitVisual';

/** Space above the orbit, under the updates line. */
const ORBIT_TOP_PAD = 14;

function nowMs() {
  return Date.now();
}

type Props = {
  size?: number;
  width?: number;
  height?: number;
  focusId?: string;
  highlightId?: string | null;
  /** Keep the lowest names above the orbit legend. */
  bottomReserve?: number;
  /** New Circle bond — pulse the spoke to this person for a few seconds. */
  celebrateId?: string | null;
  mePerson?: Person;
  onFocusPerson?: (p: Person) => void;
  onOpenProfile: (p: Person) => void;
  onInvite?: () => void;
  includeReach?: boolean;
};

type SimNode = {
  id: string;
  person: Person;
  degree: 0 | 1 | 2;
  x: number;
  y: number;
  /** Drawn position — eased toward x/y so labels stay planted. */
  sx?: number;
  sy?: number;
  z: number;
  vx: number;
  vy: number;
  r: number;
  viaName?: string;
  /** Empty invite seat — dotted + ring; opens Add. */
  empty?: boolean;
  /** During re-center: only these move; others stay frozen. */
  active?: boolean;
  /** Settled orbit radius — Circle, Known rings, invite seats. */
  ringR?: number;
  /** How many nodes share this Known ring (label density). */
  ringCount?: number;
};

type SimEdge = {
  a: string;
  b: string;
  strength: number;
  /** 1 = Circle, 2 = Known/soft, 3 = empty invite spoke */
  kind: 1 | 2 | 3;
};

type Cam = { x: number; y: number; scale: number };


function OrbitPhoto({ photo, dim }: { photo?: string; dim?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <Image
      source={avatarSource(failed ? '' : photo)}
      style={[styles.photo, dim && styles.photoDim]}
      onError={() => setFailed(true)}
    />
  );
}

function orbitCaption(person: Person, hidden: boolean, short = false) {
  if (hidden) {
    const line = privacyPublicLine(person);
    return line === 'Private' ? '?' : line;
  }
  const name = orbitFirstLabel(
    person.firstName || person.name.split(/\s+/)[0] || '',
    person.initials
  );
  if (short) return name;
  const st = person.showLocation === false ? null : orbitPlaceCode(person.location);
  return st ? `${name}\n${st}` : name;
}

/** State code for orbit labels. Bare demo cities do not match the US city index. */
const CITY_CODE: Record<string, string> = {
  'san francisco': 'CA',
  'new york': 'NY',
  chicago: 'IL',
  austin: 'TX',
  seattle: 'WA',
  'los angeles': 'CA',
  miami: 'FL',
  denver: 'CO',
  boston: 'MA',
  atlanta: 'GA',
  houston: 'TX',
  nashville: 'TN',
  'san diego': 'CA',
  washington: 'DC',
  portland: 'OR',
  brooklyn: 'NY',
  berlin: 'DE',
  phoenix: 'AZ',
  burlington: 'VT',
  lisbon: 'PT',
  'jersey city': 'NJ',
  philadelphia: 'PA',
  orlando: 'FL',
};

function orbitPlaceCode(location?: string | null) {
  const city = (location || '').split(',')[0]?.trim().toLowerCase();
  if (city && CITY_CODE[city]) return CITY_CODE[city];
  return locationStateAbbr(location);
}

function drawX(n: SimNode) {
  return n.sx ?? n.x;
}
function drawY(n: SimNode) {
  return n.sy ?? n.y;
}

/** Readable opening scale. Pinch can grow bubbles; opening never fit-zooms them huge. */
const OPEN_SCALE = 1;

function openCam(
  nodes: SimNode[],
  world: number,
  vw?: number,
  vh?: number,
  bottomReserve = 0
): Cam {
  const ego = nodes.find((n) => n.degree === 0) || nodes[0];
  const base = { x: ego?.x ?? world / 2, y: ego?.y ?? world / 2, scale: OPEN_SCALE };
  if (!vw || !vh || nodes.length < 2) return base;
  // Fit the named circle, not the faint outer reach, and keep names readable.
  const primary = nodes.filter((n) => n.degree <= 1 && !n.empty);
  const { reachX, reachY } = orbitReach(primary.length ? primary : nodes, base.x, base.y);
  const halfW = Math.max(88, vw / 2 - 28);
  const halfH = Math.max(72, orbitHalfHeight(vh, bottomReserve) - 10);
  const fitted = Math.min(OPEN_SCALE, halfW / reachX, halfH / reachY);
  return { ...base, scale: Math.max(0.72, fitted) };
}

/** Loose cloud around you — not locked to rings. */
function scatterCloud(nodes: SimNode[], cx: number, cy: number) {
  const movers = nodes.filter((n) => n.degree !== 0 && !n.empty);
  movers.forEach((n, i) => {
    const ang = i * 2.399963 + ((hash(n.id) % 17) - 8) * 0.035;
    const rad = 168 + Math.sqrt(i + 1) * 42 + (hash(n.id) % 22);
    n.x = cx + Math.cos(ang) * rad;
    n.y = cy + Math.sin(ang) * rad * 1.02;
    n.ringR = undefined;
    n.vx = 0;
    n.vy = 0;
  });
  for (let pass = 0; pass < 16; pass++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        if (a.empty || b.empty) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = (a.r || 28) * 0.62 + (b.r || 28) * 0.62 + 64;
        if (dist >= minDist) continue;
        const push = (minDist - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        if (a.degree !== 0) {
          a.x -= nx * push;
          a.y -= ny * push;
        }
        if (b.degree !== 0) {
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }
}

/** Prefer React network state; fall back to module live cache. */
function liveRootPeople(
  networkFirst: Person[],
  knownPeople: Person[]
): { directs: Person[]; known: Person[] } {
  const fromCtx = networkFirst.length > 0 || knownPeople.length > 0;
  if (fromCtx) {
    const circleIds = new Set(networkFirst.map((p) => p.id));
    return {
      directs: networkFirst.map((p) => ({ ...p, degree: 1 as const, layer: 'circle' as const })),
      known: knownPeople
        .filter((p) => !circleIds.has(p.id))
        .map((p) => ({ ...p, degree: 1 as const, layer: 'known' as const })),
    };
  }
  const circle = activeCircle();
  return {
    directs: circle.filter((p) => !layerIsKnown(p)),
    known: circle.filter((p) => layerIsKnown(p)),
  };
}

function viaMatches(p: Person, egoId: string, egoFirstName: string) {
  const via = (p.via || '').trim();
  const viaFirst = via.split(/\s+/)[0] || '';
  if ((p.bridges || []).some((b) => b.id === egoId)) return true;
  return (
    p.viaId === egoId ||
    via === egoFirstName ||
    viaFirst === egoFirstName ||
    via.toLowerCase().startsWith(egoFirstName.toLowerCase())
  );
}

function liveDrillNeighbors(
  egoId: string,
  egoFirstName: string,
  networkSecond: Person[],
  extra: Person[]
): Person[] {
  const fromSecond = networkSecond.filter((p) => viaMatches(p, egoId, egoFirstName));
  const byId = new Map<string, Person>();
  for (const p of [...fromSecond, ...extra]) {
    if (p.id === egoId || p.id === 'me') continue;
    byId.set(p.id, {
      ...p,
      // Keep person.degree (usually 2) so ghost / confidential still apply.
      layer: (p.layer === 'known' ? 'known' : 'circle') as 'circle' | 'known',
    });
  }
  return Array.from(byId.values());
}

function hash(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function quadPath(x1: number, y1: number, x2: number, y2: number, bend: number) {
  const mx = (x1 + x2) / 2 + (y2 - y1) * bend;
  const my = (y1 + y2) / 2 - (x2 - x1) * bend;
  return `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;
}

/** Stop spokes at avatar edges so lines don’t run through faces / name labels. */
function spokePath(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  bend: number
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const pad = 3;
  return quadPath(
    x1 + ux * (r1 + pad),
    y1 + uy * (r1 + pad),
    x2 - ux * (r2 + pad),
    y2 - uy * (r2 + pad),
    bend
  );
}

function worldSizeFor(vw: number, vh: number) {
  return Math.max(1400, Math.floor(Math.max(vw, vh) * 3.2));
}

function emptySeatPerson(i: number): Person {
  return {
    id: `empty-seat-${i}`,
    name: 'Add',
    firstName: 'Add',
    profession: '',
    location: '',
    interests: [],
    bio: '',
    degree: 1,
    color: '#9CA3AF',
    initials: '+',
    photo: '',
    layer: 'known',
  };
}

/** Dense-orbit art direction. Constellation won the side-by-side; depth stays available here. */
const DENSE_LOOK: 'constellation' | 'depth' = 'constellation';

const R_CIRCLE = 128;
const KNOWN_RING_RADII = [208, 268, 328];
const R_YOU = 74;
const R_CIRCLE_NODE = 60;
const R_KNOWN_NODE = 46;
const R_KNOWN_NODE_DENSE = 38;
const R_EMPTY = 48;
const R_SECOND = 28;

type OrbitLayout = {
  dense: boolean;
  circleR: number;
  circleNodeR: number;
  knownNodeR: number;
  knownPlan: { r: number; n: number }[];
};

/** Smallest ring radius that keeps neighboring faces and labels from touching. */
function radiusForSlots(count: number, chord: number, minR: number) {
  if (count <= 1) return minR;
  const need = chord / (2 * Math.sin(Math.PI / count));
  return Math.max(minR, need);
}

function orbitLayout(directs: number, known: number, emptyCount: number): OrbitLayout {
  const people = directs + known;
  const dense = people >= 12;
  const circleSlots = Math.max(directs + emptyCount, 1);
  const circleNodeR = !dense ? R_CIRCLE_NODE : circleSlots > 12 ? 36 : 42;
  const knownNodeR = !dense ? (known > 10 ? R_KNOWN_NODE_DENSE : R_KNOWN_NODE) : 30;
  const circleDraw = circleNodeR * 1.06;
  const knownDraw = knownNodeR * 0.92;
  const circleChord = dense ? Math.max(circleDraw + 12, 68) : circleDraw + 8;
  const circleR = radiusForSlots(
    circleSlots,
    circleChord,
    Math.max(R_CIRCLE, R_YOU * 0.52 + circleDraw / 2 + 16)
  );
  const knownChord = dense ? Math.max(knownDraw + 12, 62) : knownDraw + 10;
  const knownStart = Math.max(
    dense ? circleR + circleDraw / 2 + knownDraw / 2 + 34 : KNOWN_RING_RADII[0],
    radiusForSlots(Math.min(Math.max(known, 1), 12), knownChord, KNOWN_RING_RADII[0])
  );
  const knownPlan: { r: number; n: number }[] = [];
  let left = Math.max(0, known);
  let ringR = knownStart;
  while (left > 0) {
    const cap = Math.max(6, Math.floor((2 * Math.PI * ringR) / knownChord));
    const n = Math.min(left, cap);
    knownPlan.push({ r: ringR, n });
    left -= n;
    ringR += knownDraw + (dense ? 42 : 54);
  }
  return { dense, circleR, circleNodeR, knownNodeR, knownPlan };
}
/** Warm host ring — their Circle, not your gold. */
const HOST_RING = '#E4D2A8';
const RAIL_IVORY = 'rgba(228, 210, 168, 0.72)';

function emptySeatCount(directs: number, known: number) {
  if (directs >= 8) return 0;
  const room = 8 - directs;
  if (directs === 0 && known === 0) return Math.min(6, room);
  if (known >= 12) return Math.min(1, room);
  if (known >= 6) return Math.min(2, room);
  return Math.max(1, Math.min(room, 6 - directs));
}

/** Inner ring: Circle people + invite seats. Known fills outer rings as it grows. */
function placeSettledRoot(
  directs: { id: string }[],
  known: { id: string }[],
  emptyCount: number,
  cx: number,
  cy: number,
  layout: OrbitLayout
) {
  const directPos = new Map<string, { x: number; y: number }>();
  const emptyPos: { i: number; x: number; y: number }[] = [];
  const total = Math.max(directs.length + emptyCount, 1);
  const circleR = layout.circleR;
  const personAt = new Set<number>();
  if (directs.length) {
    for (let i = 0; i < directs.length; i++) {
      let slot = Math.round((i * total) / directs.length) % total;
      while (personAt.has(slot)) slot = (slot + 1) % total;
      personAt.add(slot);
    }
  }
  let pi = 0;
  let ei = 0;
  // Two Circle people otherwise stack into a vertical pole through You.
  const startAng =
    directs.length === 2 && emptyCount === 0 ? -Math.PI / 2 + Math.PI / 5 : -Math.PI / 2;
  for (let i = 0; i < total; i++) {
    const ang = (i / total) * Math.PI * 2 + startAng;
    const x = cx + Math.cos(ang) * circleR;
    const y = cy + Math.sin(ang) * circleR;
    if (personAt.has(i) && pi < directs.length) {
      directPos.set(directs[pi++].id, { x, y });
    } else {
      emptyPos.push({ i: ei++, x, y });
    }
  }
  const knownPos = new Map<string, { x: number; y: number; r: number; n: number }>();
  const plan = layout.knownPlan;
  const knownBias = Math.PI / Math.max(directs.length * 2, 4);
  let cursor = 0;
  plan.forEach((ring, ringIndex) => {
    const stagger = ringIndex * (Math.PI / Math.max(ring.n, 1));
    for (let i = 0; i < ring.n; i++) {
      const person = known[cursor++];
      if (!person) return;
      const ang =
        (i / Math.max(ring.n, 1)) * Math.PI * 2 - Math.PI / 2 + knownBias + stagger;
      knownPos.set(person.id, {
        x: cx + Math.cos(ang) * ring.r,
        y: cy + Math.sin(ang) * ring.r,
        r: ring.r,
        n: ring.n,
      });
    }
  });
  return { directPos, knownPos, emptyPos, circleR };
}

/** Vertical center of the open band between the updates line and the legend. */
function orbitAnchorY(vh: number, bottomReserve: number) {
  const bottom = Math.max(0, bottomReserve);
  return ORBIT_TOP_PAD + Math.max(80, vh - ORBIT_TOP_PAD - bottom) / 2;
}

function orbitHalfHeight(vh: number, bottomReserve: number) {
  return Math.max(72, (vh - ORBIT_TOP_PAD - Math.max(0, bottomReserve)) / 2);
}

function orbitReach(nodes: SimNode[], cx: number, cy: number) {
  let reachX = 96;
  let reachY = 96;
  for (const n of nodes) {
    const label = n.empty ? 12 : n.degree === 0 ? 22 : 34;
    const pad = (n.r || 28) + (n.empty ? 8 : 12);
    reachX = Math.max(reachX, Math.abs(n.x - cx) + pad);
    reachY = Math.max(reachY, Math.abs(n.y - cy) + pad + label);
  }
  return { reachX, reachY };
}

function snapToRing(x: number, y: number, cx: number, cy: number, ring: number) {
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy) || 1;
  return { x: cx + (dx / dist) * ring, y: cy + (dy / dist) * ring };
}

function fitCam(
  nodes: SimNode[],
  vw: number,
  vh: number,
  world: number,
  bottomReserve: number
): Cam {
  if (!nodes.length) return { x: world / 2, y: world / 2, scale: 1 };
  const ego = nodes.find((n) => n.degree === 0) || nodes[0];
  const cx = ego.x;
  const cy = ego.y;
  const { reachX, reachY } = orbitReach(nodes, cx, cy);
  const halfW = Math.max(88, vw / 2 - 12);
  const halfH = orbitHalfHeight(vh, bottomReserve);
  const scale = Math.min(2.15, halfW / reachX, halfH / reachY);
  return { x: cx, y: cy, scale: Math.max(0.42, scale) };
}

function buildStars(world: number, count = 110) {
  const stars: { x: number; y: number; r: number; o: number }[] = [];
  for (let i = 0; i < count; i++) {
    const h = hash(`star-${i}`);
    stars.push({
      x: ((h % 1000) / 1000) * world,
      y: (((h * 17) % 1000) / 1000) * world,
      r: 0.55 + (h % 7) * 0.3,
      o: 0.1 + (h % 40) / 120,
    });
  }
  return stars;
}

/** Root (you) or drilled Direct — root never shows FoF. */
function buildGraph(
  egoId: string | null,
  world: number,
  _includeReach: boolean,
  mePerson: Person | undefined,
  networkFirst: Person[],
  knownPeople: Person[],
  networkSecond: Person[],
  drillExtra: Person[]
): { nodes: SimNode[]; edges: SimEdge[]; egoName: string } {
  const you = mePerson || ME;
  const cx = world / 2;
  const cy = world / 2;
  const nodes: SimNode[] = [];
  const edges: SimEdge[] = [];
  const edgeKey = new Set<string>();
  const pushEdge = (e: SimEdge) => {
    const key = e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`;
    if (edgeKey.has(key)) return;
    edgeKey.add(key);
    edges.push(e);
  };
  const byId = new Map<string, SimNode>();
  const { directs: rootDirects, known: rootKnown } = liveRootPeople(networkFirst, knownPeople);

  const addNode = (
    person: Person,
    degree: 0 | 1 | 2,
    opts?: { viaName?: string; x?: number; y?: number }
  ) => {
    if (byId.has(person.id)) return byId.get(person.id)!;
    const h = hash(person.id + (egoId || 'root'));
    const ang = (h % 360) * (Math.PI / 180);
    const rad = degree === 0 ? 0 : degree === 1 ? 95 + (h % 55) : 165 + (h % 90);
    const n: SimNode = {
      id: person.id,
      person,
      degree,
      x: opts?.x ?? cx + Math.cos(ang) * rad,
      y: opts?.y ?? cy + Math.sin(ang) * rad,
      z: degree === 0 ? 1 : degree === 1 ? 0.8 : 0.28,
      vx: 0,
      vy: 0,
      r: degree === 0 ? R_YOU : degree === 1 ? R_CIRCLE_NODE : R_SECOND,
      viaName: opts?.viaName,
      active: true,
    };
    nodes.push(n);
    byId.set(person.id, n);
    return n;
  };

  // —— Drilled into a Direct ——
  // Same bubble sizes / ring geometry as your own orbit; no invite seats.
  if (egoId) {
    const fromRoot =
      rootDirects.find((p) => p.id === egoId) ||
      rootKnown.find((p) => p.id === egoId) ||
      getPerson(egoId);
    const egoPerson: Person = fromRoot || {
      id: egoId,
      name: 'Friend',
      firstName: 'Friend',
      profession: '',
      location: '',
      interests: [],
      bio: '',
      degree: 1,
      color: Colors.accent,
      initials: '?',
      photo: '',
      layer: 'circle',
    };
    const theirs = liveDrillNeighbors(
      egoId,
      egoPerson.firstName || 'Friend',
      networkSecond,
      drillExtra
    );
    const theirCircle = theirs.filter((p) => p.layer !== 'known');
    const theirKnown = theirs.filter((p) => p.layer === 'known');
    // You sit in their Circle ring so the path back to you is obvious.
    const layoutDirects = [{ id: 'me' }, ...theirCircle.map((p) => ({ id: p.id }))];
    const layoutKnown = theirKnown.map((p) => ({ id: p.id }));
    const layout = orbitLayout(layoutDirects.length, layoutKnown.length, 0);
    const settled = placeSettledRoot(layoutDirects, layoutKnown, 0, cx, cy, layout);
    const core = addNode({ ...egoPerson, id: egoId }, 0, { x: cx, y: cy });
    core.ringR = 0;
    // Same face size as Circle peers — host champagne ring, not a giant center.
    core.r = 54;
    core.z = 0.9;

    const mePos = settled.directPos.get('me');
    const me = addNode(
      { ...you, id: 'me', degree: 1, layer: 'circle' },
      1,
      mePos ? { x: mePos.x, y: mePos.y } : undefined
    );
    // Match peer Circle bubble size — gold ring reads as “you”, not bigger face.
    me.r = 54;
    me.ringR = settled.circleR;
    me.z = 0.85;
    pushEdge({ a: core.id, b: 'me', strength: 1.35, kind: 1 });

    theirCircle.forEach((p) => {
      const pos = settled.directPos.get(p.id);
      const n = addNode(
        {
          ...p,
          degree: 2,
          viaId: egoId,
          via: egoPerson.firstName,
          layer: 'circle',
        },
        1,
        pos ? { x: pos.x, y: pos.y, viaName: egoPerson.firstName } : { viaName: egoPerson.firstName }
      );
      n.r = 54;
      n.z = 0.8;
      n.ringR = settled.circleR;
      pushEdge({ a: core.id, b: p.id, strength: 1, kind: 1 });
    });

    theirKnown.forEach((p) => {
      const pos = settled.knownPos.get(p.id);
      const n = addNode(
        {
          ...p,
          degree: 2,
          viaId: egoId,
          via: egoPerson.firstName,
          layer: 'known',
        },
        1,
        pos
          ? { x: pos.x, y: pos.y, viaName: egoPerson.firstName }
          : { viaName: egoPerson.firstName }
      );
      n.r = 46;
      n.z = 0.45;
      n.ringR = pos?.r || layout.knownPlan[0]?.r || KNOWN_RING_RADII[0];
      n.ringCount = pos?.n || theirKnown.length;
      pushEdge({ a: core.id, b: p.id, strength: 0.55, kind: 2 });
    });

    nodes.forEach((n) => {
      n.sx = n.x;
      n.sy = n.y;
    });
    return { nodes, edges, egoName: egoPerson.firstName };
  }

  // —— Root: live Circle + Known, plus invite seats on your own orbit. ——
  const emptyCount = emptySeatCount(rootDirects.length, rootKnown.length);
  const layout = orbitLayout(rootDirects.length, rootKnown.length, emptyCount);
  const settled = placeSettledRoot(rootDirects, rootKnown, emptyCount, cx, cy, layout);
  const core = addNode({ ...you, id: 'me' }, 0, { x: cx, y: cy });
  core.ringR = 0;
  rootDirects.forEach((p) => {
    const pos = settled.directPos.get(p.id);
    const n = addNode(
      { ...p, degree: 1, layer: 'circle' },
      1,
      pos ? { x: pos.x, y: pos.y } : undefined
    );
    n.r = 54;
    n.ringR = settled.circleR;
    pushEdge({ a: core.id, b: p.id, strength: 1, kind: 1 });
  });
  rootKnown.forEach((p) => {
    const pos = settled.knownPos.get(p.id);
    const n = addNode(
      { ...p, degree: 1, layer: 'known' },
      1,
      pos ? { x: pos.x, y: pos.y } : undefined
    );
    n.r = 46;
    n.z = 0.45;
    n.ringR = pos?.r || layout.knownPlan[0]?.r || KNOWN_RING_RADII[0];
    n.ringCount = pos?.n || rootKnown.length;
    pushEdge({ a: core.id, b: p.id, strength: 0.55, kind: 2 });
  });
  settled.emptyPos.forEach((pos) => {
    const seat = emptySeatPerson(pos.i);
    const n = addNode(seat, 1, { x: pos.x, y: pos.y });
    n.empty = true;
    n.r = R_EMPTY;
    n.z = 0.2;
    n.ringR = settled.circleR;
    n.vx = 0;
    n.vy = 0;
    pushEdge({ a: core.id, b: seat.id, strength: 0.2, kind: 3 });
  });

  scatterCloud(nodes, cx, cy);
  nodes.forEach((n) => {
    if (n.degree === 0) n.r = 68;
    n.sx = n.x;
    n.sy = n.y;
  });
  return { nodes, edges, egoName: you.firstName || 'You' };
}

export function ForceNetworkGraph({
  size = 360,
  width,
  height,
  focusId,
  highlightId,
  celebrateId,
  mePerson,
  onFocusPerson,
  onOpenProfile,
  onInvite,
  includeReach = true,
  bottomReserve = 0,
}: Props) {
  // Subscribe so orbit rebuilds when /me/network lands (Discover already did).
  const { networkFirst, networkSecond, knownPeople, fetchPersonCircle } = useApp();
  const [drillExtra, setDrillExtra] = useState<Person[]>([]);
  const vw = Math.max(280, Math.floor(width ?? size));
  const vh = Math.max(200, Math.floor(height ?? size));
  const world = worldSizeFor(vw, vh);
  const [tick, setTick] = useState(0);
  const [knownPulse] = useState(() => new Animated.Value(0));
  const [cam, setCam] = useState<Cam>({ x: world / 2, y: world / 2, scale: 1 });
  /** null = full galaxy around you; otherwise drilled into that Direct id. */
  const [drillId, setDrillId] = useState<string | null>(
    focusId && focusId !== 'me' ? focusId : null
  );
  const [focusSeen, setFocusSeen] = useState(focusId);
  const [graph, setGraph] = useState<{ key: string; nodes: SimNode[]; edges: SimEdge[] }>({
    key: '',
    nodes: [],
    edges: [],
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [frozenIds, setFrozenIds] = useState<Set<string> | null>(null);

  // Parent Orbit focus (Discover deep-link / profile intro) drives drill.
  if (focusId !== focusSeen) {
    setFocusSeen(focusId);
    setDrillId(focusId && focusId !== 'me' ? focusId : null);
  }

  const simRef = useRef<{ nodes: SimNode[]; edges: SimEdge[] } | null>(null);
  const camRef = useRef(cam);
  const interactUntilRef = useRef(0);
  const selectedIdRef = useRef<string | null>(null);
  const activeIdsRef = useRef<Set<string> | null>(null);
  const camAnimRef = useRef<{
    until: number;
    from: Cam;
    to: Cam;
    start: number;
  } | null>(null);
  const pendingDrillRef = useRef<string | null | undefined>(undefined);
  const pinch0 = useRef<number | null>(null);
  const pinchCam = useRef<Cam | null>(null);
  /** Once a pinch starts, ignore leftover one-finger motion until release. */
  const pinchActiveRef = useRef(false);
  /** Drag a bubble in world space — camera stays locked. */
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    originPageX: number;
    originPageY: number;
    moved: boolean;
  } | null>(null);
  const pinnedIdsRef = useRef<Set<string>>(new Set());

  if (!drillId && drillExtra.length) {
    setDrillExtra([]);
  }

  useEffect(() => {
    if (!drillId) return;
    let cancelled = false;
    void fetchPersonCircle(drillId).then((people) => {
      if (!cancelled) setDrillExtra(people || []);
    });
    return () => {
      cancelled = true;
    };
  }, [drillId, fetchPersonCircle]);

  const networkSig = useMemo(() => {
    const ids = [
      ...networkFirst.map((p) => p.id),
      ...networkSecond.map((p) => p.id),
      ...knownPeople.map((p) => `k:${p.id}`),
      ...drillExtra.map((p) => `d:${p.id}`),
    ].sort();
    return ids.join(',');
  }, [networkFirst, networkSecond, knownPeople, drillExtra]);

  const graphKey = `galaxy-drill|${drillId || 'root'}|${includeReach}|${world}|${vw}x${vh}|${bottomReserve}|${mePerson?.name || ''}|${networkSig}`;
  const stars = useMemo(() => buildStars(world), [world]);
  /** After load/drill, keep forces asleep until user pans or taps. */
  const asleepRef = useRef(true);

  useLayoutEffect(() => {
    camRef.current = cam;
  }, [cam]);

  if (graph.key !== graphKey) {
    const built = buildGraph(
      drillId,
      world,
      includeReach,
      mePerson,
      networkFirst,
      knownPeople,
      networkSecond,
      drillExtra
    );
    built.nodes.forEach((n) => {
      n.vx = 0;
      n.vy = 0;
      n.active = true;
    });
    setGraph({ key: graphKey, nodes: built.nodes, edges: built.edges });
    const nextCam = openCam(built.nodes, world, vw, vh, bottomReserve);
    // Drilled orbits often have fewer nodes; don’t fit-zoom them larger than your orbit.
    setCam(
      drillId
        ? { ...nextCam, scale: Math.min(nextCam.scale, OPEN_SCALE) }
        : nextCam
    );
    setSelectedId(null);
    setFrozenIds(null);
  }

  useLayoutEffect(() => {
    simRef.current = { nodes: graph.nodes, edges: graph.edges };
    asleepRef.current = false;
    selectedIdRef.current = null;
    activeIdsRef.current = null;
    interactUntilRef.current = 0;
    camAnimRef.current = null;
    pendingDrillRef.current = undefined;
  }, [graph.key, graph.nodes, graph.edges]);

  const startCamAnim = (to: Cam, ms = 650) => {
    const now = nowMs();
    camAnimRef.current = {
      start: now,
      until: now + ms,
      from: { ...camRef.current },
      to,
    };
  };

  /** Freeze everyone except the tapped Circle Direct (+ linked nodes) while we re-center. */
  const beginDrill = (direct: SimNode) => {
    const sim = simRef.current;
    if (!sim || drillId) return;

    const active = new Set<string>([direct.id]);
    sim.edges.forEach((e) => {
      if (e.a === direct.id) active.add(e.b);
      if (e.b === direct.id) active.add(e.a);
    });

    activeIdsRef.current = active;
    selectedIdRef.current = direct.id;
    setFrozenIds(active);
    setSelectedId(direct.id);
    interactUntilRef.current = nowMs() + 900;
    pendingDrillRef.current = direct.id;

    sim.nodes.forEach((n) => {
      n.vx = 0;
      n.vy = 0;
      n.active = active.has(n.id);
    });

    const cx = world / 2;
    const cy = world / 2;
    // Soft target: pull selected toward center; neighbors orbit near them.
    const targetCore = { x: cx, y: cy };
    direct.x = direct.x; // keep current; lerp via forces toward center only for actives

    // Keep drill at the same opening scale as your orbit — never zoom bubbles up.
    startCamAnim({ x: targetCore.x, y: targetCore.y, scale: OPEN_SCALE }, 700);

    // After calm re-center, swap topology to drilled subgraph.
    setTimeout(() => {
      if (pendingDrillRef.current !== direct.id) return;
      const pos = new Map<string, { x: number; y: number }>();
      // Seed drilled graph with selected near center.
      pos.set(direct.id, { x: cx, y: cy });
      let i = 0;
      active.forEach((id) => {
        if (id === direct.id) return;
        const ang = (i / Math.max(active.size - 1, 1)) * Math.PI * 2;
        pos.set(id, { x: cx + Math.cos(ang) * 115, y: cy + Math.sin(ang) * 115 });
        i += 1;
      });
      setDrillId(direct.id);
      onFocusPerson?.(direct.person);
      // graphKey effect rebuilds; also clear freeze
      activeIdsRef.current = null;
      setFrozenIds(null);
      pendingDrillRef.current = undefined;
      interactUntilRef.current = nowMs() + 400;
      startCamAnim({ x: cx, y: cy, scale: OPEN_SCALE }, 400);
    }, 620);
  };

  const exitDrill = () => {
    const cx = world / 2;
    const cy = world / 2;
    pendingDrillRef.current = null;
    activeIdsRef.current = null;
    selectedIdRef.current = 'me';
    setFrozenIds(null);
    setSelectedId('me');
    interactUntilRef.current = nowMs() + 500;
    const sim = simRef.current;
    sim?.nodes.forEach((n) => {
      n.vx = 0;
      n.vy = 0;
      n.active = true;
    });
    // Leave their orbit immediately so your graph rebuilds; then settle the camera.
    setDrillId(null);
    onFocusPerson?.(mePerson || ME);
    startCamAnim({ x: cx, y: cy, scale: OPEN_SCALE }, 420);
    setTimeout(() => {
      activeIdsRef.current = null;
      setFrozenIds(null);
      interactUntilRef.current = nowMs() + 350;
      const next = openCam(simRef.current?.nodes || [], world, vw, vh, bottomReserve);
      startCamAnim({ ...next, scale: Math.min(next.scale, OPEN_SCALE) }, 380);
    }, 40);
  };

  useEffect(() => {
    let raf = 0;
    let alive = true;
    let activeApp = AppState.currentState === 'active';
    let last = 0;
    const sub = AppState.addEventListener('change', (s) => {
      activeApp = s === 'active';
    });

    const loop = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      if (!activeApp) return;
      if (now - last < 32) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0.032);
      last = now;

      // Camera ease during drill transitions.
      const ca = camAnimRef.current;
      if (ca) {
        const u = Math.min(1, (now - ca.start) / Math.max(1, ca.until - ca.start));
        const e = 1 - Math.pow(1 - u, 3);
        setCam({
          x: ca.from.x + (ca.to.x - ca.from.x) * e,
          y: ca.from.y + (ca.to.y - ca.from.y) * e,
          scale: ca.from.scale + (ca.to.scale - ca.from.scale) * e,
        });
        if (u >= 1) camAnimRef.current = null;
      }

      const sim = simRef.current;
      if (!sim) return;
      const { nodes, edges } = sim;
      const cx = world / 2;
      const cy = world / 2;
      const pad = 48;
      const holding = now < interactUntilRef.current;
      const activeSet = activeIdsRef.current;
      const transitioning = holding && !!activeSet;

      // During drill re-center: freeze non-actives completely; gentle pull on actives only.
      if (transitioning) {
        const selected = selectedIdRef.current;
        nodes.forEach((n) => {
          if (!activeSet!.has(n.id)) {
            n.vx = 0;
            n.vy = 0;
            return;
          }
          if (n.id === selected) {
            n.vx += (cx - n.x) * 0.06;
            n.vy += (cy - n.y) * 0.06;
          } else {
            const dx = n.x - cx;
            const dy = n.y - cy;
            const dist = Math.hypot(dx, dy) || 1;
            const rest = 120;
            n.vx += ((dx / dist) * rest + cx - n.x) * 0.03;
            n.vy += ((dy / dist) * rest + cy - n.y) * 0.03;
          }
          n.vx *= 0.75;
          n.vy *= 0.75;
          if (Math.abs(n.vx) < 0.02) n.vx = 0;
          if (Math.abs(n.vy) < 0.02) n.vy = 0;
          n.x += n.vx * (dt * 60);
          n.y += n.vy * (dt * 60);
        });
        setTick((x) => x + 1);
        return;
      }

      // Free orbit keeps a slow idle drift so the field feels alive.
      if (asleepRef.current && !holding && drillId) {
        return;
      }

      const soft = holding ? 0.12 : 1;
      const V_CAP = 2.2;

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (a.empty) continue;
        // Weak center gravity — core only; leaves don't constantly crawl.
        if (a.degree === 0) {
          a.vx += (cx - a.x) * 0.012 * soft;
          a.vy += (cy - a.y) * 0.012 * soft;
        }

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          if (b.empty) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.01;
          const minDist = a.r + b.r + (a.degree === 2 || b.degree === 2 ? 14 : 36);
          // Repel only when overlapping — no long-range buzz.
          if (dist < minDist) {
            const push = ((minDist - dist) / minDist) * 1.1 * soft;
            const nx = dx / dist;
            const ny = dy / dist;
            a.vx -= nx * push;
            a.vy -= ny * push;
            b.vx += nx * push;
            b.vy += ny * push;
          }
        }
      }

      edges.forEach((e) => {
        if (e.kind === 3) return; // empty seats stay put
        const a = nodes.find((n) => n.id === e.a);
        const b = nodes.find((n) => n.id === e.b);
        if (!a || !b || a.empty || b.empty) return;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const spoke = a.degree === 0 ? b : b.degree === 0 ? a : null;
        const rest = e.kind === 1 ? 210 : 268;
        const stretch = dist - rest;
        // Loose springs — people stay loosely gathered, not locked on a ring.
        if (Math.abs(stretch) < 18) return;
        const k = (e.kind === 1 ? 0.006 : 0.0035) * e.strength * soft;
        const nx = dx / dist;
        const ny = dy / dist;
        a.vx += nx * stretch * k;
        a.vy += ny * stretch * k;
        b.vx -= nx * stretch * k;
        b.vy -= ny * stretch * k;
      });

      const damp = holding ? 0.72 : 0.94;
      let maxV = 0;
      const pinned = pinnedIdsRef.current;
      const draggingId = dragRef.current?.id;
      nodes.forEach((n) => {
        if (n.empty) {
          n.vx = 0;
          n.vy = 0;
          return;
        }
        if (pinned.has(n.id) || n.id === draggingId) {
          n.vx = 0;
          n.vy = 0;
          return;
        }
        if (!drillId && n.degree !== 0) {
          const phase = hash(n.id) * 0.017;
          n.vx += Math.sin(now / 1500 + phase) * 0.018;
          n.vy += Math.cos(now / 1750 + phase) * 0.016;
        }
        n.vx *= damp;
        n.vy *= damp;
        n.vx = Math.max(-V_CAP, Math.min(V_CAP, n.vx));
        n.vy = Math.max(-V_CAP, Math.min(V_CAP, n.vy));
        n.x += n.vx * (dt * 60);
        n.y += n.vy * (dt * 60);
        n.x = Math.min(world - pad, Math.max(pad, n.x));
        n.y = Math.min(world - pad, Math.max(pad, n.y));
        const ease = 0.16;
        n.sx = (n.sx ?? n.x) + (n.x - (n.sx ?? n.x)) * ease;
        n.sy = (n.sy ?? n.y) + (n.y - (n.sy ?? n.y)) * ease;
        maxV = Math.max(maxV, Math.abs(n.vx), Math.abs(n.vy), Math.abs(n.x - n.sx), Math.abs(n.y - n.sy));
      });

      if (maxV > 0.01 || holding || camAnimRef.current || !drillId) {
        setTick((x) => x + 1);
      }
    };

    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      sub.remove();
      cancelAnimationFrame(raf);
    };
  }, [world, drillId]);

  const clearPinch = () => {
    pinch0.current = null;
    pinchCam.current = null;
    pinchActiveRef.current = false;
  };

  const panOrigin = useRef({ x: 0, y: 0 });
  const pinchStart = useRef(1);
  const SCALE_MIN = 0.42;
  const SCALE_MAX = 2.45;
  // Handlers run on touch, not during render. Refs keep the latest camera.
  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .maxPointers(1)
    .minDistance(8)
    // eslint-disable-next-line react-hooks/refs
    .onStart(() => {
      camAnimRef.current = null;
      panOrigin.current = { x: camRef.current.x, y: camRef.current.y };
    })
    // eslint-disable-next-line react-hooks/refs
    .onUpdate((e) => {
      const scale = camRef.current.scale || 1;
      setCam({
        x: panOrigin.current.x - e.translationX / scale,
        y: panOrigin.current.y - e.translationY / scale,
        scale,
      });
    });
  const pinchGesture = Gesture.Pinch()
    .runOnJS(true)
    // eslint-disable-next-line react-hooks/refs
    .onStart(() => {
      camAnimRef.current = null;
      pinchStart.current = camRef.current.scale || 1;
    })
    // eslint-disable-next-line react-hooks/refs
    .onUpdate((e) => {
      const next = Math.min(SCALE_MAX, Math.max(SCALE_MIN, pinchStart.current * e.scale));
      setCam({ x: camRef.current.x, y: camRef.current.y, scale: next });
    });
  const viewGesture = Gesture.Simultaneous(panGesture, pinchGesture);

  void tick;
  const nodes = graph.nodes;
  const edges = graph.edges;
  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);
  const frozen = frozenIds;

  const wake = () => {
    asleepRef.current = false;
  };

  const onNodePress = (n: SimNode) => {
    wake();
    // Back: center ego or "You" while drilled → full galaxy.
    // Second tap on the Direct you drilled into → their profile. Chevron exits.
    if (drillId && (n.id === drillId || (n.degree === 0 && n.id !== 'me'))) {
      selectedIdRef.current = n.id;
      setSelectedId(n.id);
      onOpenProfile(n.person);
      return;
    }
    if (drillId && (n.degree === 0 || n.id === 'me')) {
      exitDrill();
      return;
    }

    // Drill into a Circle Direct from the root galaxy (Known opens profile).
    if (!drillId && n.degree === 1 && n.person.layer !== 'known') {
      beginDrill(n);
      return;
    }

    // Known / drilled neighbors → open profile.
    selectedIdRef.current = n.id;
    setSelectedId(n.id);
    interactUntilRef.current = nowMs() + 400;
    nodes.forEach((node) => {
      node.vx *= 0.05;
      node.vy *= 0.05;
    });
    onOpenProfile(n.person);
  };

  const onNodePressRef = useRef(onNodePress);
  const drillIdRef = useRef(drillId);
  useLayoutEffect(() => {
    onNodePressRef.current = onNodePress;
    drillIdRef.current = drillId;
  });

  /** Raw responders (not PanResponder) — claim before the pinch layer can. */
  const nodeDragProps = (nodeId: string) => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: { nativeEvent: { pageX: number; pageY: number } }) => {
      const live = simRef.current?.nodes.find((x) => x.id === nodeId);
      if (!live || live.degree === 0 || live.empty) return;
      camAnimRef.current = null;
      asleepRef.current = false;
      dragRef.current = {
        id: nodeId,
        startX: live.x,
        startY: live.y,
        originPageX: e.nativeEvent.pageX,
        originPageY: e.nativeEvent.pageY,
        moved: false,
      };
      pinnedIdsRef.current.add(nodeId);
    },
    onResponderMove: (e: { nativeEvent: { pageX: number; pageY: number } }) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== nodeId) return;
      const live = simRef.current?.nodes.find((x) => x.id === nodeId);
      if (!live) return;
      const dxScreen = e.nativeEvent.pageX - drag.originPageX;
      const dyScreen = e.nativeEvent.pageY - drag.originPageY;
      if (Math.abs(dxScreen) + Math.abs(dyScreen) > 6) drag.moved = true;
      const s = camRef.current.scale || 1;
      let x = drag.startX + dxScreen / s;
      let y = drag.startY + dyScreen / s;
      const pad = 48;
      x = Math.min(world - pad, Math.max(pad, x));
      y = Math.min(world - pad, Math.max(pad, y));
      live.x = x;
      live.y = y;
      live.vx = 0;
      live.vy = 0;
      setTick((t) => t + 1);
    },
    onResponderRelease: () => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (drag) {
        setTimeout(() => pinnedIdsRef.current.delete(drag.id), 450);
      }
      if (drag && !drag.moved) {
        const live = simRef.current?.nodes.find((x) => x.id === nodeId);
        if (live) onNodePressRef.current(live);
      } else if (drag) {
        interactUntilRef.current = nowMs() + 600;
        asleepRef.current = false;
      }
    },
    onResponderTerminate: () => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (drag) pinnedIdsRef.current.delete(drag.id);
    },
  });

  const sorted = [...nodes].sort((a, b) => a.z - b.z);
  const t = tick * 0.032;
  const { directs: liveDirects, known: liveKnown } = liveRootPeople(
    networkFirst,
    knownPeople
  );
  /** Glow empty + seats when the orbit has nobody yet. */
  const promptKnown = !drillId && liveDirects.length === 0 && liveKnown.length === 0;

  useEffect(() => {
    if (!promptKnown) {
      knownPulse.stopAnimation();
      knownPulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(knownPulse, {
          toValue: 1,
          duration: 780,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(knownPulse, {
          toValue: 0,
          duration: 780,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [promptKnown, knownPulse]);
  const egoNode =
    nodes.find((n) => n.degree === 0) ||
    (drillId ? byId[drillId] : byId.me) ||
    null;

  return (
    <View style={[styles.viewport, { width: vw, height: vh }]}>
      <GestureDetector gesture={viewGesture}>
        <View style={StyleSheet.absoluteFill} />
      </GestureDetector>
      <View
        pointerEvents="box-none"
        style={{
          width: world,
          height: world,
          // Top-left origin: scale without shoving focus. No whole-orbit rotate.
          transformOrigin: 'top left',
          transform: [
            { translateX: vw / 2 - cam.x * cam.scale },
            { translateY: orbitAnchorY(vh, bottomReserve) - cam.y * cam.scale },
            { scale: cam.scale },
          ],
        }}
      >
        <Svg width={world} height={world} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="hostGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={HOST_RING} stopOpacity="0.28" />
              <Stop offset="45%" stopColor={HOST_RING} stopOpacity="0.08" />
              <Stop offset="100%" stopColor={HOST_RING} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="nebulaWarm" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#E4C98A" stopOpacity="0.16" />
              <Stop offset="55%" stopColor="#8A6A3A" stopOpacity="0.05" />
              <Stop offset="100%" stopColor="#8A6A3A" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="nebulaCool" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#7E93A8" stopOpacity="0.12" />
              <Stop offset="62%" stopColor="#314252" stopOpacity="0.05" />
              <Stop offset="100%" stopColor="#314252" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          {/* Sparse starfield — quiet constellation. */}
          {stars.map((s, i) => (
            <Circle
              key={`st-${i}`}
              cx={s.x}
              cy={s.y}
              r={s.r}
              fill="#F4F0E8"
              opacity={s.o * 0.35}
            />
          ))}

          {false && !drillId && nodes.filter((n) => n.degree === 1 && !n.empty).length >= 12 && egoNode ? (
            <>
              <Circle
                cx={egoNode.x}
                cy={egoNode.y}
                r={DENSE_LOOK === 'constellation' ? 210 : 188}
                fill={DENSE_LOOK === 'constellation' ? 'url(#nebulaWarm)' : 'url(#nebulaCool)'}
                opacity={DENSE_LOOK === 'constellation' ? 0.9 : 0.35}
              />
              <Circle
                cx={egoNode.x + (DENSE_LOOK === 'depth' ? Math.sin(t * 0.35) * 6 : 0)}
                cy={egoNode.y}
                r={DENSE_LOOK === 'constellation' ? 292 : 268}
                fill="url(#nebulaCool)"
                opacity={DENSE_LOOK === 'constellation' ? 0.85 : 0.55}
              />
            </>
          ) : null}

          {/* Rails sit inside the faces so the ring never cuts through people. */}
          {egoNode && drillId
            ? (() => {
                const ringRs = Array.from(
                  new Set(
                    nodes
                      .filter((n) => n.degree === 1 && !n.empty && n.ringR)
                      .map((n) => Math.round(n.ringR || 0))
                  )
                ).sort((a, b) => a - b);
                const rails = ringRs.length ? ringRs : [R_CIRCLE];
                return rails.map((ringR, ringIndex) => {
                  const circleRail = ringIndex === 0;
                  const r = Math.max(58, ringR - (circleRail ? 28 : 22));
                  return (
                    <Circle
                      key={`ring-${ringR}`}
                      cx={egoNode.x}
                      cy={egoNode.y}
                      r={r}
                      fill="none"
                      stroke={circleRail ? RAIL_IVORY : ORBIT_LAYER_RING.known}
                      strokeWidth={circleRail ? 1.05 : 0.7}
                      opacity={circleRail ? 0.42 : 0.2}
                    />
                  );
                });
              })()
            : null}
          {egoNode && drillId ? (
            <Circle
              cx={drawX(egoNode)}
              cy={drawY(egoNode)}
              r={84}
              fill="url(#hostGlow)"
              opacity={1}
            />
          ) : null}

          {edges.map((e, i) => {
            const a = byId[e.a];
            const b = byId[e.b];
            if (!a || !b) return null;
            // Hide edges to frozen nodes during transition so the web doesn't thrash visually.
            const ra = Math.max(8, (a.r || 24) * 0.45);
            const rb = Math.max(8, (b.r || 24) * 0.45);
            if (frozen && (!frozen.has(a.id) || !frozen.has(b.id))) {
              return (
                <Path
                  key={`fe-${i}`}
                  d={spokePath(drawX(a), drawY(a), ra, drawX(b), drawY(b), rb, 0.08)}
                  stroke="rgba(156,163,175,0.25)"
                  strokeWidth={0.7}
                  strokeDasharray="3 7"
                  fill="none"
                  opacity={0.12}
                />
              );
            }
            const hot = !!highlightId && (a.id === highlightId || b.id === highlightId);
            const celebrating =
              !!celebrateId &&
              ((a.id === celebrateId && (b.id === 'me' || b.degree === 0)) ||
                (b.id === celebrateId && (a.id === 'me' || a.degree === 0)));
            const blip = celebrating ? 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(t * 7.5)) : 1;
            const isDirect = e.kind === 1;
            const isEmptySpoke = e.kind === 3;
            const toYou = !!drillId && (a.id === 'me' || b.id === 'me');
            // Mockup: Circle spokes are straight; Known/empty stay soft curves.
            const bend = isDirect ? 0 : isEmptySpoke ? 0.02 : 0.08 + Math.sin(t * 0.35 + i) * 0.012;
            const spoke = spokePath(drawX(a), drawY(a), ra, drawX(b), drawY(b), rb, bend);
            return (
              <React.Fragment key={`fe-${i}`}>
                {toYou ? (
                  <Path
                    d={spoke}
                    stroke={Colors.accent}
                    strokeWidth={6}
                    fill="none"
                    opacity={0.22}
                    strokeLinecap="round"
                  />
                ) : null}
                <Path
                  d={spoke}
                  stroke={
                    toYou
                      ? Colors.accent
                      : isEmptySpoke
                        ? ORBIT_LAYER_RING.known
                        : isDirect
                          ? ORBIT_LAYER_RING.circle
                          : ORBIT_LAYER_RING.known
                  }
                  strokeWidth={
                    celebrating
                      ? 2.4 + blip * 0.5
                      : toYou
                        ? 3.1
                        : hot && isDirect
                          ? 2.2
                          : isEmptySpoke
                            ? 0.9
                            : isDirect
                              ? 1.35
                              : 0.85
                  }
                  // Circle = solid. Known + empty seats = dashed grey.
                  {...(!isDirect
                    ? { strokeDasharray: isEmptySpoke ? '2 6' : '3 6' }
                    : { strokeDasharray: '0' })}
                  fill="none"
                  opacity={
                    celebrating
                      ? blip
                      : toYou
                        ? 1
                        : !drillId && nodes.filter((node) => node.degree === 1 && !node.empty).length >= 12
                          ? hot
                            ? 0.55
                            : isDirect
                              ? 0.12
                              : 0.06
                          : hot && isDirect
                            ? 0.9
                            : isEmptySpoke
                              ? 0.28
                              : isDirect
                                ? 0.58
                                : Math.max(0.14, 0.32 - knownPeople.length * 0.006)
                  }
                  strokeLinecap="round"
                />
              </React.Fragment>
            );
          })}
        </Svg>

        {sorted.map((n) => {
          if (n.empty) {
            const draw = 60;
            const hit = 72;
            const glowSize = 68;
            const glowSeat = promptKnown;
            return (
              <Pressable
                key={n.id}
                onPress={() => onInvite?.()}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={
                  glowSeat ? 'Add people you know to start your Circle' : 'Add someone'
                }
                style={{
                  position: 'absolute',
                  left: drawX(n) - hit / 2,
                  top: drawY(n) - hit / 2,
                  width: hit,
                  height: hit,
                  zIndex: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'visible',
                  opacity: glowSeat ? 1 : 0.55,
                }}
              >
                <View
                  pointerEvents="none"
                  style={{
                    width: glowSeat ? glowSize : draw,
                    height: glowSeat ? glowSize : draw,
                    overflow: 'visible',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {glowSeat ? (
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.knownGlow,
                        {
                          left: 0,
                          top: 0,
                          width: glowSize,
                          height: glowSize,
                          borderRadius: glowSize / 2,
                          opacity: knownPulse.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.35, 0.85],
                          }),
                          transform: [
                            {
                              scale: knownPulse.interpolate({
                                inputRange: [0, 1],
                                outputRange: [1, 1.08],
                              }),
                            },
                          ],
                        },
                      ]}
                    />
                  ) : null}
                  <View
                    pointerEvents="none"
                    style={[
                      styles.node,
                      styles.emptySeat,
                      glowSeat && styles.emptySeatGlow,
                      {
                        width: draw,
                        height: draw,
                        borderRadius: draw / 2,
                      },
                    ]}
                  >
                    <Text style={[styles.emptyPlus, glowSeat && styles.emptyPlusGlow]}>+</Text>
                  </View>
                </View>
                {glowSeat ? (
                  <Text pointerEvents="none" style={styles.knownPrompt}>
                    Add
                  </Text>
                ) : null}
              </Pressable>
            );
          }

          const isKnown = layerIsKnown(n.person) || isKnownPathPerson(n.person);
          const isDrilledYou = !!drillId && n.id === 'me';
          const isRootYou = !drillId && n.degree === 0;
          const isYouGold = isRootYou || isDrilledYou;
          const isHost = !!drillId && n.degree === 0 && n.id !== 'me';
          const isCircleDirect = n.degree === 1 && !isKnown && !isDrilledYou;
          const isSecond = n.degree === 2;
          const orbitDense = !drillId && nodes.filter((node) => node.degree === 1 && !node.empty).length >= 12;
          const depthScale =
            orbitDense && DENSE_LOOK === 'depth' ? (isKnown ? 0.86 : isCircleDirect ? 1.08 : 1) : 1;
          // Drilled orbit: host + You + their Circle share one face size (no z-inflate).
          const draw =
            n.r *
            (isYouGold || isHost || (drillId && n.degree === 1 && !isKnown)
              ? 1
              : isKnown || isSecond
                ? 0.92
                : 0.88 + n.z * 0.22) *
            depthScale;
          const hit = Math.max(draw, isKnown || isSecond ? 46 : 54);
          const celebrating = !!celebrateId && n.id === celebrateId;
          const hot =
            celebrating || highlightId === n.id || selectedId === n.id;
          const hidden = isIdentityHidden(n.person);
          const isFrozen = !!(frozen && !frozen.has(n.id));
          // Gold = You (own orbit + on theirs). Champagne = their Circle center. Emerald = Circle.
          const ring = isYouGold
            ? Colors.accent
            : isHost
              ? HOST_RING
              : isKnown
                ? ORBIT_LAYER_RING.known
                : ORBIT_LAYER_RING.circle;
          const celebrateScale = celebrating
            ? 1 + 0.06 * (0.5 + 0.5 * Math.sin(t * 7.5))
            : 1;

          const isYou = n.degree === 0 || n.id === 'me';
          const touch = Math.max(hit, 62);
          const youHalo = draw + 8;
          const a11y = isDrilledYou
            ? 'You · in their Circle'
            : hidden
              ? privacyPublicLine(n.person) || 'Confidential'
              : n.person.firstName || n.person.name || 'Person';
          const wrapStyle = {
            position: 'absolute' as const,
            left: drawX(n) - touch / 2,
            top: drawY(n) - touch / 2,
            width: touch,
            height: touch,
            overflow: 'visible' as const,
            zIndex:
              Math.round(15 + n.z * 70) +
              (n.degree === 0 ? 50 : isDrilledYou ? 36 : isCircleDirect ? 20 : isKnown ? 8 : 0) +
              (celebrating ? 40 : 0),
            alignItems: 'center' as const,
            justifyContent: 'center' as const,
            opacity: isFrozen
              ? 0.18
              : n.degree === 0
                ? 1
                : celebrating
                  ? 1
                  : orbitDense && DENSE_LOOK === 'constellation' && isCircleDirect
                    ? 0.9 + 0.1 * (0.5 + 0.5 * Math.sin(t * 1.3 + hash(n.id) * 0.01))
                    : orbitDense && DENSE_LOOK === 'depth' && isKnown
                      ? 0.72
                      : isCircleDirect
                        ? 0.98
                        : isKnown
                          ? 0.86
                          : 0.42,
            transform: celebrating
              ? [{ scale: celebrateScale }]
              : orbitDense && DENSE_LOOK === 'depth' && isKnown
                ? [{ translateX: Math.sin(t * 0.45) * 2.2 }, { translateY: Math.cos(t * 0.4) * 1.6 }]
                : undefined,
          };

          const labelsOpen = cam.scale >= 0.72 || hot || n.degree === 0 || isDrilledYou || isHost;
          const showMain =
            labelsOpen &&
            (n.degree === 0 ||
              isDrilledYou ||
              hot ||
              isCircleDirect ||
              (isKnown && !isFrozen));
          const showSecond = !showMain && isSecond && (hot || n.z > 0.4) && !isFrozen;
          const caption = isDrilledYou
            ? 'You'
            : showSecond
              ? n.viaName
                ? `via ${n.viaName}`
                : orbitCaption(n.person, hidden, false)
              : showMain
                ? orbitCaption(n.person, hidden, false)
                : null;

          const bubble = (
            <>
              <View
                pointerEvents="none"
                style={[
                  styles.node,
                  {
                    width: draw,
                    height: draw,
                    borderRadius: draw / 2,
                    borderColor: ring,
                    borderWidth: isYouGold
                      ? 2.5
                      : celebrating || isHost
                        ? 2.4
                        : isKnown
                          ? 1.4
                          : 2,
                    borderStyle: isKnown ? 'dashed' : 'solid',
                    backgroundColor: hidden ? '#161412' : Colors.bgElevated,
                    shadowColor: isYouGold
                      ? Colors.accent
                      : isHost
                        ? HOST_RING
                        : isKnown
                          ? 'transparent'
                          : ORBIT_LAYER_RING.circle,
                    shadowOpacity: isFrozen
                      ? 0
                      : isYouGold
                        ? 0.7
                        : isHost
                          ? 0.34
                          : isCircleDirect
                            ? 0.28
                            : 0,
                    shadowRadius: isYouGold
                      ? 18
                      : isHost || isCircleDirect
                        ? 8
                        : 0,
                  },
                ]}
              >
                {hidden ? (
                  <Text style={styles.q}>?</Text>
                ) : (
                  <OrbitPhoto photo={n.person.photo} dim={isKnown || isSecond} />
                )}
              </View>
              {isYouGold ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.youRing,
                    {
                      width: youHalo,
                      height: youHalo,
                      borderRadius: youHalo / 2,
                      left: (touch - youHalo) / 2,
                      top: (touch - youHalo) / 2,
                    },
                  ]}
                />
              ) : null}
              {caption ? (
                <Text
                  style={[
                    isKnown || showSecond ? styles.labelDim : styles.label,
                    styles.labelOut,
                    styles.labelCloud,
                    {
                      left: touch / 2 - 36,
                      top: touch / 2 + draw / 2 + 4,
                    },
                  ]}
                  numberOfLines={2}
                  pointerEvents="none"
                >
                  {caption}
                </Text>
              ) : null}
            </>
          );

          // You / frozen: Pressable tap. Others: View + PanResponder
          // (Pressable swallows drag on native).
          if (isYou || isFrozen) {
            return (
              <Pressable
                key={n.id}
                onPress={() => onNodePress(n)}
                hitSlop={10}
                disabled={isFrozen}
                accessibilityRole="button"
                accessibilityLabel={a11y}
                style={wrapStyle}
              >
                {bubble}
              </Pressable>
            );
          }

          return (
            <View
              key={n.id}
              {...nodeDragProps(n.id)}
              accessibilityRole="button"
              accessibilityLabel={a11y}
              style={wrapStyle}
            >
              {bubble}
            </View>
          );
        })}
      </View>

      {drillId ? (
        <Pressable
          onPress={exitDrill}
          style={styles.homeChip}
          accessibilityRole="button"
          accessibilityLabel="Back to your orbit"
        >
          <Ionicons name="home" size={16} color="#F3E6C8" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: {
    alignSelf: 'center',
    overflow: 'hidden',
    // Transparent so index.tsx ember gradients show through — no panel seam.
    backgroundColor: 'transparent',
    borderRadius: 0,
  },
  node: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  youRing: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: Colors.accent,
    backgroundColor: 'transparent',
    zIndex: 1,
    shadowColor: Colors.accent,
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  emptySeat: {
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: ORBIT_LAYER_RING.known,
    backgroundColor: 'rgba(11,11,11,0.35)',
  },
  emptyPlus: {
    color: 'rgba(119,115,109,0.9)',
    fontSize: 28,
    fontWeight: '300',
    marginTop: -1,
  },
  emptySeatGlow: {
    borderColor: Colors.accent,
    backgroundColor: 'rgba(214,180,119,0.16)',
  },
  emptyPlusGlow: {
    color: Colors.accent,
    fontWeight: '500',
  },
  knownGlow: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.7)',
    backgroundColor: 'rgba(214,180,119,0.08)',
    shadowColor: Colors.accent,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  knownPrompt: {
    position: 'absolute',
    top: 62,
    width: 64,
    left: -8,
    textAlign: 'center',
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  photo: { width: '100%', height: '100%', borderRadius: 999 },
  photoDim: { opacity: 0.42 },
  q: { color: '#F8FAFC', fontWeight: '700', fontSize: 16 },
  label: {
    color: 'rgba(245,236,220,0.95)',
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
    width: 132,
    textAlign: 'center',
    textShadowColor: 'rgba(2,6,23,0.95)',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
  labelDim: {
    color: 'rgba(228, 220, 208, 0.96)',
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    width: 132,
    textAlign: 'center',
    textShadowColor: 'rgba(2,6,23,0.9)',
    textShadowRadius: 5,
  },
  labelOut: {
    position: 'absolute',
    marginTop: 0,
  },
  labelDense: {
    fontSize: 10,
    width: 68,
  },
  labelCloud: {
    color: 'rgba(248, 241, 228, 0.96)',
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    lineHeight: 14,
    width: 72,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 5,
    textShadowOffset: { width: 0, height: 1 },
    backgroundColor: 'rgba(8, 7, 6, 0.42)',
    borderRadius: 6,
    overflow: 'hidden',
    paddingTop: 1,
  },
  homeChip: {
    position: 'absolute',
    top: 12,
    left: 12,
    zIndex: 40,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(12, 11, 10, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(228, 201, 138, 0.45)',
  },
});
