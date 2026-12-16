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
import { MaterialCommunityIcons } from '@expo/vector-icons';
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
import { BackArrow } from '@/components/ui';
import { Colors, Fonts } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { avatarSource } from '@/lib/avatars';
import { orbitFirstLabel } from '@/lib/inputLimits';
import { layerIsKnown, ORBIT_LAYER_RING } from '@/lib/orbitVisual';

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

function orbitCaption(person: Person, hidden: boolean) {
  if (hidden) {
    const line = privacyPublicLine(person);
    return line === 'Private' ? '?' : line;
  }
  const name = orbitFirstLabel(
    person.firstName || person.name.split(/\s+/)[0] || '',
    person.initials
  );
  const st = person.showLocation === false ? null : locationStateAbbr(person.location);
  return st ? `${name} · ${st}` : name;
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

const R_CIRCLE = 128;
const R_DRILL = 130;
const KNOWN_RING_RADII = [208, 268, 328];
const KNOWN_RING_CAPS = [10, 14, 18];
const R_YOU = 74;
const R_CIRCLE_NODE = 60;
const R_KNOWN_NODE = 46;
const R_KNOWN_NODE_DENSE = 38;
const R_EMPTY = 48;
const R_SECOND = 28;
/** Warm host ring — their Circle, not your gold. */
const HOST_RING = '#E4D2A8';
const RAIL_IVORY = 'rgba(228, 210, 168, 0.72)';

function knownRingPlan(count: number): { r: number; n: number }[] {
  const plan: { r: number; n: number }[] = [];
  let left = Math.max(0, count);
  for (let ring = 0; left > 0; ring++) {
    const r =
      ring < KNOWN_RING_RADII.length
        ? KNOWN_RING_RADII[ring]
        : KNOWN_RING_RADII[KNOWN_RING_RADII.length - 1] + (ring - KNOWN_RING_RADII.length + 1) * 54;
    const cap = ring < KNOWN_RING_CAPS.length ? KNOWN_RING_CAPS[ring] : 20;
    const n = Math.min(left, cap);
    plan.push({ r, n });
    left -= n;
  }
  return plan;
}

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
  cy: number
) {
  const directPos = new Map<string, { x: number; y: number }>();
  const emptyPos: { i: number; x: number; y: number }[] = [];
  const total = Math.max(directs.length + emptyCount, 1);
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
    const x = cx + Math.cos(ang) * R_CIRCLE;
    const y = cy + Math.sin(ang) * R_CIRCLE;
    if (personAt.has(i) && pi < directs.length) {
      directPos.set(directs[pi++].id, { x, y });
    } else {
      emptyPos.push({ i: ei++, x, y });
    }
  }
  const knownPos = new Map<string, { x: number; y: number; r: number; n: number }>();
  const plan = knownRingPlan(known.length);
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
  return { directPos, knownPos, emptyPos };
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
    const label = n.empty ? 12 : n.degree === 0 ? 22 : 28;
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
    const core = addNode({ ...egoPerson, id: egoId }, 0, { x: cx, y: cy });

    const theirs = liveDrillNeighbors(
      egoId,
      egoPerson.firstName || 'Friend',
      networkSecond,
      drillExtra
    );
    const ring: { kind: 'me' | 'person'; person?: Person }[] = [{ kind: 'me' }];
    theirs.forEach((p) => ring.push({ kind: 'person', person: p }));
    // Their orbit is theirs — invite seats belong on your own Circle only.
    const total = Math.max(ring.length, 1);
    core.ringR = 0;
    ring.forEach((slot, i) => {
      const ang = (i / total) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(ang) * R_DRILL;
      const y = cy + Math.sin(ang) * R_DRILL;
      if (slot.kind === 'me') {
        const me = addNode({ ...you, id: 'me', degree: 1, layer: 'circle' }, 1, { x, y });
        me.ringR = R_DRILL;
        pushEdge({ a: core.id, b: 'me', strength: 1, kind: 1 });
        return;
      }
      const p = slot.person!;
      const n = addNode(
        {
          ...p,
          degree: 2,
          viaId: egoId,
          via: egoPerson.firstName,
          layer: p.layer === 'known' ? 'known' : 'circle',
        },
        1,
        { viaName: egoPerson.firstName, x, y }
      );
      n.ringR = R_DRILL;
      pushEdge({ a: core.id, b: p.id, strength: 1, kind: 1 });
    });

    return { nodes, edges, egoName: egoPerson.firstName };
  }

  // —— Root: live Circle + Known, plus invite seats on your own orbit. ——
  const emptyCount = emptySeatCount(rootDirects.length, rootKnown.length);
  const settled = placeSettledRoot(rootDirects, rootKnown, emptyCount, cx, cy);
  const core = addNode({ ...you, id: 'me' }, 0, { x: cx, y: cy });
  core.ringR = 0;
  rootDirects.forEach((p) => {
    const pos = settled.directPos.get(p.id);
    const n = addNode(
      { ...p, degree: 1, layer: 'circle' },
      1,
      pos ? { x: pos.x, y: pos.y } : undefined
    );
    n.ringR = R_CIRCLE;
    pushEdge({ a: core.id, b: p.id, strength: 1, kind: 1 });
  });
  rootKnown.forEach((p) => {
    const pos = settled.knownPos.get(p.id);
    const n = addNode(
      { ...p, degree: 1, layer: 'known' },
      1,
      pos ? { x: pos.x, y: pos.y } : undefined
    );
    n.r = (pos?.n || 1) > 10 ? R_KNOWN_NODE_DENSE : R_KNOWN_NODE;
    n.z = 0.45;
    n.ringR = pos?.r || KNOWN_RING_RADII[0];
    n.ringCount = pos?.n || rootKnown.length;
    pushEdge({ a: core.id, b: p.id, strength: 0.55, kind: 2 });
  });
  settled.emptyPos.forEach((pos) => {
    const seat = emptySeatPerson(pos.i);
    const n = addNode(seat, 1, { x: pos.x, y: pos.y });
    n.empty = true;
    n.r = R_EMPTY;
    n.z = 0.2;
    n.ringR = R_CIRCLE;
    n.vx = 0;
    n.vy = 0;
    pushEdge({ a: core.id, b: seat.id, strength: 0.2, kind: 3 });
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
    setCam(fitCam(built.nodes, vw, vh, world, bottomReserve));
    setSelectedId(null);
    setFrozenIds(null);
  }

  useLayoutEffect(() => {
    simRef.current = { nodes: graph.nodes, edges: graph.edges };
    asleepRef.current = true;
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

    startCamAnim({ x: targetCore.x, y: targetCore.y, scale: Math.max(camRef.current.scale, 1.05) }, 700);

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
      startCamAnim({ x: cx, y: cy, scale: 1.05 }, 400);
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
      n.active = n.degree === 0 || n.id === 'me';
    });
    startCamAnim({ x: cx, y: cy, scale: 1 }, 500);
    setTimeout(() => {
      setDrillId(null);
      onFocusPerson?.(mePerson || ME);
      activeIdsRef.current = null;
      setFrozenIds(null);
      interactUntilRef.current = nowMs() + 350;
    }, 280);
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

      // Calm open: no force steps until the user interacts.
      if (asleepRef.current && !holding) {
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
          const minDist = a.r + b.r + (a.degree === 2 || b.degree === 2 ? 14 : 20);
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
        const rest = e.kind === 1 ? 115 : 90;
        const stretch = dist - rest;
        // Dead zone so springs go truly slack near rest length.
        if (Math.abs(stretch) < 6) return;
        const k = (e.kind === 1 ? 0.014 : 0.008) * e.strength * soft;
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
      // Root orbit: keep Circle + seats locked to the visual ring (mockup geometry).
      // Dragged bubbles keep their new angle; radius eases back onto the rail.
      if (!drillId) {
        nodes.forEach((n) => {
          if (n.degree !== 1) return;
          if (n.id === draggingId) return;
          const RING = n.ringR || (n.person.layer === 'known' ? KNOWN_RING_RADII[0] : R_CIRCLE);
          const snapped = snapToRing(n.x, n.y, cx, cy, RING);
          n.x += (snapped.x - n.x) * 0.35;
          n.y += (snapped.y - n.y) * 0.35;
          n.vx *= 0.5;
          n.vy *= 0.5;
        });
      }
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
        n.vx *= damp;
        n.vy *= damp;
        n.vx = Math.max(-V_CAP, Math.min(V_CAP, n.vx));
        n.vy = Math.max(-V_CAP, Math.min(V_CAP, n.vy));
        if (Math.abs(n.vx) < 0.015) n.vx = 0;
        if (Math.abs(n.vy) < 0.015) n.vy = 0;
        n.x += n.vx * (dt * 60);
        n.y += n.vy * (dt * 60);
        n.x = Math.min(world - pad, Math.max(pad, n.x));
        n.y = Math.min(world - pad, Math.max(pad, n.y));
        maxV = Math.max(maxV, Math.abs(n.vx), Math.abs(n.vy));
      });

      // Sleep when settled — stop re-rendering perpetual micro-motion.
      if (maxV > 0.02 || holding || camAnimRef.current) {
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

  /** Pinch-zoom only — one-finger pan disabled so the orbit can’t slide away. */
  const pinchResponders = {
    onStartShouldSetResponder: () => false,
    onStartShouldSetResponderCapture: (e: GestureResponderEvent) =>
      e.nativeEvent.touches.length >= 2,
    onMoveShouldSetResponder: (e: GestureResponderEvent) =>
      e.nativeEvent.touches.length >= 2,
    onMoveShouldSetResponderCapture: (e: GestureResponderEvent) =>
      e.nativeEvent.touches.length >= 2,
    onResponderGrant: (e: GestureResponderEvent) => {
      camAnimRef.current = null;
      if (e.nativeEvent.touches.length < 2) return;
      const [a, b] = e.nativeEvent.touches;
      pinchActiveRef.current = true;
      pinch0.current = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
      pinchCam.current = {
        x: camRef.current.x,
        y: camRef.current.y,
        scale: camRef.current.scale,
      };
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const touches = e.nativeEvent.touches;
      if (touches.length < 2) return;
      const [a, b] = touches;
      const d = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
      pinchActiveRef.current = true;
      camAnimRef.current = null;
      if (!pinch0.current || pinch0.current < 24 || !pinchCam.current) {
        pinch0.current = Math.max(d, 1);
        pinchCam.current = {
          x: camRef.current.x,
          y: camRef.current.y,
          scale: camRef.current.scale,
        };
        return;
      }
      const PINCH_SENSITIVITY = 0.3;
      const SCALE_MIN = 0.42;
      const SCALE_MAX = 2.45;
      const MAX_STEP = 0.06;
      const rawRatio = d / pinch0.current;
      const eased = 1 + (rawRatio - 1) * PINCH_SENSITIVITY;
      let nextScale = pinchCam.current.scale * eased;
      const cur = camRef.current.scale;
      nextScale = Math.min(cur * (1 + MAX_STEP), Math.max(cur * (1 - MAX_STEP), nextScale));
      nextScale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, nextScale));
      setCam({
        x: pinchCam.current.x,
        y: pinchCam.current.y,
        scale: nextScale,
      });
    },
    onResponderRelease: () => clearPinch(),
    onResponderTerminate: () => clearPinch(),
  };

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
      const onRoot = !drillIdRef.current;
      const isKnown = live.person.layer === 'known';
      if (onRoot && live.degree === 1 && !isKnown) {
        const cx = world / 2;
        const cy = world / 2;
        const RING = live.ringR || R_CIRCLE;
        const snapped = snapToRing(x, y, cx, cy, RING);
        x = snapped.x;
        y = snapped.y;
      } else if (onRoot && isKnown) {
        const cx = world / 2;
        const cy = world / 2;
        const RING = live.ringR || KNOWN_RING_RADII[0];
        const snapped = snapToRing(x, y, cx, cy, RING);
        x = snapped.x;
        y = snapped.y;
      } else {
        const pad = 48;
        x = Math.min(world - pad, Math.max(pad, x));
        y = Math.min(world - pad, Math.max(pad, y));
      }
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
  const promptKnown = !drillId && knownPeople.length === 0;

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
      {/* Pinch sits behind bubbles so one-finger drag isn’t stolen. */}
      <View style={StyleSheet.absoluteFill} {...pinchResponders} />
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
            <RadialGradient id="egoGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={Colors.accent} stopOpacity="0.28" />
              <Stop offset="45%" stopColor={Colors.accent} stopOpacity="0.08" />
              <Stop offset="100%" stopColor={Colors.accent} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="hostGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={HOST_RING} stopOpacity="0.28" />
              <Stop offset="45%" stopColor={HOST_RING} stopOpacity="0.08" />
              <Stop offset="100%" stopColor={HOST_RING} stopOpacity="0" />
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

          {/* Rails sit inside the faces so the ring never cuts through people. */}
          {egoNode
            ? (drillId
                ? [R_DRILL]
                : Array.from(
                    new Set(
                      nodes
                        .map((n) => n.ringR)
                        .filter((r): r is number => typeof r === 'number' && r > 0)
                    )
                  ).sort((a, b) => a - b)
              ).map((ringR) => {
                const r = Math.max(
                  58,
                  ringR - (ringR === R_CIRCLE || ringR === R_DRILL ? 28 : 22)
                );
                return (
                  <Circle
                    key={`ring-${ringR}`}
                    cx={egoNode.x}
                    cy={egoNode.y}
                    r={r}
                    fill="none"
                    stroke={drillId ? RAIL_IVORY : ringR === R_CIRCLE ? RAIL_IVORY : ORBIT_LAYER_RING.known}
                    strokeWidth={drillId ? 1.05 : ringR === R_CIRCLE ? 0.95 : 0.6}
                    opacity={drillId ? 0.42 : ringR === R_CIRCLE ? 0.26 : 0.12}
                  />
                );
              })
            : null}
          {egoNode ? (
            <Circle
              cx={egoNode.x}
              cy={egoNode.y}
              r={84}
              fill={drillId ? 'url(#hostGlow)' : 'url(#egoGlow)'}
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
                  d={spokePath(a.x, a.y, ra, b.x, b.y, rb, 0.08)}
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
            return (
              <Path
                key={`fe-${i}`}
                d={spokePath(a.x, a.y, ra, b.x, b.y, rb, bend)}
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
                      ? 2.2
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
                      ? 0.95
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
            );
          })}
        </Svg>

        {sorted.map((n) => {
          if (n.empty) {
            const draw = 60;
            const hit = 72;
            const glowSize = 68;
            const glowSeat = promptKnown && n.id === 'empty-seat-0';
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
                  left: n.x - hit / 2,
                  top: n.y - hit / 2,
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

          const isKnown = n.person.layer === 'known';
          const isDrilledYou = !!drillId && n.id === 'me';
          const isHost = !!drillId && n.degree === 0 && n.id !== 'me';
          const isCircleDirect = n.degree === 1 && !isKnown && !isDrilledYou;
          const isSecond = n.degree === 2;
          const draw = n.r * (isKnown || isSecond ? 0.92 : 0.88 + n.z * 0.22);
          const hit = Math.max(draw, isKnown || isSecond ? 46 : 54);
          const celebrating = !!celebrateId && n.id === celebrateId;
          const hot =
            celebrating || highlightId === n.id || selectedId === n.id;
          const hidden = isIdentityHidden(n.person);
          const isFrozen = !!(frozen && !frozen.has(n.id));
          // Gold = You. Champagne = their Circle center. Emerald = your Circle people.
          const ring =
            (!drillId && n.degree === 0) || isDrilledYou
              ? Colors.accent
              : isHost
                ? HOST_RING
                : isCircleDirect
                  ? ORBIT_LAYER_RING.circle
                  : isKnown
                    ? ORBIT_LAYER_RING.known
                    : ORBIT_LAYER_RING.known;
          const celebrateScale = celebrating
            ? 1 + 0.06 * (0.5 + 0.5 * Math.sin(t * 7.5))
            : 1;

          const isYou = n.degree === 0 || n.id === 'me';
          const touch = Math.max(hit, isDrilledYou ? 70 : 62);
          const a11y = isDrilledYou
            ? 'You · in their Circle'
            : hidden
              ? privacyPublicLine(n.person) || 'Confidential'
              : n.person.firstName || n.person.name || 'Person';
          const wrapStyle = {
            position: 'absolute' as const,
            left: n.x - touch / 2,
            top: n.y - touch / 2,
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
                  : isCircleDirect
                    ? 0.95
                    : isKnown
                      ? 0.78
                      : 0.42,
            transform: celebrating ? [{ scale: celebrateScale }] : undefined,
          };

          let labelLx = 0;
          let labelLy = draw / 2 + 10;
          const knownDense = isKnown && (n.ringCount || 0) > 8;
          const showMain =
            n.degree === 0 ||
            isDrilledYou ||
            isCircleDirect ||
            (isKnown && !isFrozen && (!knownDense || hot)) ||
            hot;
          const showSecond = !showMain && isSecond && (hot || n.z > 0.4) && !isFrozen;
          if (showMain || showSecond) {
            if (egoNode && n.id !== egoNode.id) {
              const dx = n.x - egoNode.x;
              const dy = n.y - egoNode.y;
              const len = Math.hypot(dx, dy) || 1;
              const dist = draw / 2 + 14;
              // Side names sit under the face so a wider orbit keeps them on screen.
              if (Math.abs(dx) > Math.abs(dy) * 0.72) {
                labelLx = 0;
                labelLy = draw / 2 + 12;
              } else {
                labelLx = (dx / len) * dist;
                labelLy = (dy / len) * dist;
              }
            }
          }
          const caption = isDrilledYou
            ? 'You'
            : showSecond
              ? n.viaName
                ? `via ${n.viaName}`
                : orbitCaption(n.person, hidden)
              : showMain
                ? orbitCaption(n.person, hidden)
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
                    borderWidth: celebrating
                      ? 2.4
                      : n.degree === 0
                        ? 2.4
                        : isCircleDirect
                          ? 2
                          : 1.15,
                    borderStyle: isKnown ? 'dashed' : 'solid',
                    backgroundColor: hidden ? '#161412' : Colors.bgElevated,
                    shadowColor:
                      (!drillId && n.degree === 0) || isDrilledYou
                        ? Colors.accent
                        : isHost
                          ? HOST_RING
                          : isCircleDirect
                            ? ORBIT_LAYER_RING.circle
                            : 'transparent',
                    shadowOpacity: isFrozen
                      ? 0
                      : (!drillId && n.degree === 0) || isDrilledYou
                        ? 0.45
                        : isHost
                          ? 0.34
                          : isCircleDirect
                            ? 0.28
                            : 0,
                    shadowRadius:
                      (!drillId && n.degree === 0) || isDrilledYou
                        ? 14
                        : isHost || isCircleDirect
                          ? 8
                          : 0,
                    ...((!drillId && n.degree === 0) || isDrilledYou
                      ? {
                          borderColor: Colors.accent,
                          borderWidth: 2.4,
                        }
                      : isHost
                        ? {
                            borderColor: HOST_RING,
                            borderWidth: 2.2,
                          }
                        : isCircleDirect
                          ? {
                              borderColor: ORBIT_LAYER_RING.circle,
                              borderWidth: 2,
                            }
                          : isKnown
                            ? {
                                borderColor: ORBIT_LAYER_RING.known,
                                borderWidth: 1.15,
                              }
                            : null),
                  },
                ]}
              >
                {hidden ? (
                  <Text style={styles.q}>?</Text>
                ) : (
                  <OrbitPhoto photo={n.person.photo} dim={isKnown || isSecond} />
                )}
              </View>
              {isDrilledYou ? (
                <View
                  style={[styles.crown, { top: Math.max(0, (touch - draw) / 2 - 12) }]}
                  pointerEvents="none"
                >
                  <MaterialCommunityIcons name="crown" size={14} color={Colors.accent} />
                </View>
              ) : null}
              {caption ? (
                <Text
                  style={[
                    isKnown || showSecond ? styles.labelDim : styles.label,
                    styles.labelOut,
                    {
                      left: touch / 2 + labelLx - 66,
                      top: touch / 2 + labelLy - 8,
                    },
                  ]}
                  numberOfLines={1}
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
        <BackArrow onPress={exitDrill} style={styles.backChip} />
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
  crown: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 4,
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
  photoDim: { opacity: 0.9 },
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
  backChip: {
    position: 'absolute',
    top: 12,
    left: 12,
    zIndex: 40,
  },
});
