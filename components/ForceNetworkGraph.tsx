/**
 * Living force-directed orbit — pannable starfield with Circle (green) + Known (gray),
 * drill-down into a Direct's neighborhood. Used by the Orbit tab.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  ME,
  Person,
  activeCircle,
  isIdentityHidden,
  portrait,
  reachThroughCircle,
} from '@/constants/mockData';
import { Colors, Fonts } from '@/constants/theme';
import { avatarSource } from '@/lib/avatars';
import { layerIsKnown, ORBIT_LAYER_RING } from '@/lib/orbitVisual';

type Props = {
  size?: number;
  width?: number;
  height?: number;
  focusId?: string;
  highlightId?: string | null;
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
};

type SimEdge = {
  a: string;
  b: string;
  strength: number;
  /** 1 = Circle, 2 = Known/soft, 3 = empty invite spoke */
  kind: 1 | 2 | 3;
};

type Cam = { x: number; y: number; scale: number };

/** Seed roster — used only when the live circle is empty so Orbit still matches the approved look. */
const SEED_DIRECT: {
  id: string;
  name: string;
  role: string;
  kind: 'men' | 'women';
  n: number;
  color: string;
}[] = [
  { id: 'fx-misha', name: 'Misha Volkov', role: 'Logo Designer', kind: 'women', n: 44, color: '#A78BFA' },
  { id: 'fx-james', name: 'James Chen', role: 'Venture Capital', kind: 'men', n: 11, color: '#818CF8' },
  { id: 'fx-alex', name: 'Alex Rivera', role: 'Web Designer', kind: 'men', n: 22, color: '#C4B5FD' },
  { id: 'fx-nina', name: 'Nina Alvarez', role: 'Growth Ads', kind: 'women', n: 17, color: '#FB7185' },
  { id: 'fx-priya', name: 'Priya Shah', role: 'Product Lead', kind: 'women', n: 32, color: '#34D399' },
  { id: 'fx-omar', name: 'Omar Haddad', role: 'Chef', kind: 'men', n: 41, color: '#FBBF24' },
  { id: 'fx-sam', name: 'Sam Ortiz', role: 'Engineer', kind: 'men', n: 15, color: '#67E8F9' },
  { id: 'fx-lena', name: 'Lena Brooks', role: 'Attorney', kind: 'women', n: 28, color: '#F472B6' },
];

const SEED_KNOWN: {
  id: string;
  name: string;
  role: string;
  kind: 'men' | 'women';
  n: number;
  color: string;
}[] = [
  { id: 'fxk-jamie', name: 'Jamie Cole', role: 'Contacts', kind: 'women', n: 8, color: '#9CA3AF' },
  { id: 'fxk-devon', name: 'Devon Blake', role: 'Search', kind: 'men', n: 29, color: '#9CA3AF' },
  { id: 'fxk-riley', name: 'Riley Ng', role: 'Contacts', kind: 'women', n: 41, color: '#9CA3AF' },
  { id: 'fxk-casey', name: 'Casey Wu', role: 'Search', kind: 'men', n: 3, color: '#9CA3AF' },
  { id: 'fxk-morgan', name: 'Morgan Lee', role: 'Contacts', kind: 'women', n: 18, color: '#9CA3AF' },
];

/** Appear only when drilling into a Direct — that person's neighborhood. */
const SEED_SECOND: {
  id: string;
  name: string;
  role: string;
  via: string;
  kind: 'men' | 'women';
  n: number;
  color: string;
}[] = [
  { id: 'fx2-kai', name: 'Kai Mendel', role: 'Illustrator', via: 'fx-misha', kind: 'men', n: 52, color: '#A3E635' },
  { id: 'fx2-rue', name: 'Rue Patel', role: 'Brand Strategist', via: 'fx-misha', kind: 'women', n: 21, color: '#C4A574' },
  { id: 'fx2-jon', name: 'Jon Park', role: 'Angel', via: 'fx-james', kind: 'men', n: 33, color: '#94A3B8' },
  { id: 'fx2-ava', name: 'Ava Kim', role: 'Operator', via: 'fx-james', kind: 'women', n: 12, color: '#818CF8' },
  { id: 'fx2-teo', name: 'Teo Alvarez', role: 'Frontend', via: 'fx-alex', kind: 'men', n: 48, color: '#67E8F9' },
  { id: 'fx2-mira', name: 'Mira Sol', role: 'Motion', via: 'fx-alex', kind: 'women', n: 39, color: '#F9A8D4' },
  { id: 'fx2-ben', name: 'Ben Cruz', role: 'Media Buyer', via: 'fx-nina', kind: 'men', n: 19, color: '#FB7185' },
  { id: 'fx2-zoe', name: 'Zoe Hart', role: 'Copywriter', via: 'fx-nina', kind: 'women', n: 26, color: '#FDBA74' },
  { id: 'fx2-ian', name: 'Ian Cole', role: 'PM', via: 'fx-priya', kind: 'men', n: 7, color: '#34D399' },
  { id: 'fx2-nova', name: 'Nova Reed', role: 'Researcher', via: 'fx-priya', kind: 'women', n: 55, color: '#5EEAD4' },
  { id: 'fx2-luis', name: 'Luis Ortega', role: 'Sommelier', via: 'fx-omar', kind: 'men', n: 61, color: '#FBBF24' },
  { id: 'fx2-cara', name: 'Cara Nguyen', role: 'Counsel', via: 'fx-lena', kind: 'women', n: 9, color: '#F472B6' },
];

function seedPerson(
  row: { id: string; name: string; role: string; kind: 'men' | 'women'; n: number; color: string },
  degree: 1 | 2,
  opts?: { viaName?: string; layer?: 'circle' | 'known' }
): Person {
  const firstName = row.name.split(/\s+/)[0] || row.name;
  const last = row.name.split(/\s+/)[1] || '';
  return {
    id: row.id,
    name: row.name,
    firstName,
    profession: row.role,
    location: 'New York, NY',
    interests: [],
    bio: '',
    degree,
    color: row.color,
    initials: `${firstName[0] || ''}${last[0] || ''}`.toUpperCase(),
    photo: portrait(row.kind, row.n),
    via: opts?.viaName,
    layer: opts?.layer || 'circle',
  };
}

/** Live network only — never inject demo seeds into a shipping Orbit. */
function liveRootPeople(): { directs: Person[]; known: Person[] } {
  const circle = activeCircle();
  return {
    directs: circle.filter((p) => !layerIsKnown(p)),
    known: circle.filter((p) => layerIsKnown(p)),
  };
}

function liveDrillNeighbors(egoId: string, egoFirstName: string): Person[] {
  return reachThroughCircle()
    .filter((p) => p.viaId === egoId || p.via === egoFirstName)
    .map((p) => ({
      ...p,
      degree: 1 as const,
      layer: (p.layer === 'known' ? 'known' : 'circle') as 'circle' | 'known',
    }));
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

function worldSizeFor(vw: number, vh: number) {
  return Math.max(1400, Math.floor(Math.max(vw, vh) * 3.2));
}

/** Settled rings: Circle Directs inner, Known outer — calm first frame, no FoF. */
function placeSettledRoot(
  directs: { id: string }[],
  known: { id: string }[],
  cx: number,
  cy: number
) {
  const directPos = new Map<string, { x: number; y: number }>();
  const R1 = 118;
  directs.forEach((d, i) => {
    const ang = (i / Math.max(directs.length, 1)) * Math.PI * 2 - Math.PI / 2;
    directPos.set(d.id, { x: cx + Math.cos(ang) * R1, y: cy + Math.sin(ang) * R1 });
  });
  const knownPos = new Map<string, { x: number; y: number }>();
  const R_KNOWN = 195;
  // Offset Known angles so they sit in the gaps between Directs.
  const knownBias = Math.PI / Math.max(directs.length * 2, 2);
  known.forEach((k, i) => {
    const ang =
      (i / Math.max(known.length, 1)) * Math.PI * 2 - Math.PI / 2 + knownBias;
    knownPos.set(k.id, {
      x: cx + Math.cos(ang) * R_KNOWN,
      y: cy + Math.sin(ang) * R_KNOWN,
    });
  });
  return { directPos, knownPos };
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
  mePerson?: Person
): { nodes: SimNode[]; edges: SimEdge[]; egoName: string } {
  const you = mePerson || ME;
  const cx = world / 2;
  const cy = world / 2;
  const nodes: SimNode[] = [];
  const edges: SimEdge[] = [];
  const byId = new Map<string, SimNode>();
  const { directs: rootDirects, known: rootKnown } = liveRootPeople();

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
      r: degree === 0 ? 48 : degree === 1 ? 34 : 19,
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
      SEED_DIRECT.find((d) => d.id === egoId);
    const egoPerson: Person =
      fromRoot && 'firstName' in fromRoot && 'profession' in fromRoot
        ? (fromRoot as Person)
        : fromRoot
          ? seedPerson(fromRoot as (typeof SEED_DIRECT)[number], 1)
          : ({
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
            } as Person);
    const core = addNode({ ...egoPerson, id: egoId }, 0, { x: cx, y: cy });

    addNode(
      { ...you, id: 'me', degree: 1, layer: 'circle' },
      1,
      { x: cx - 110, y: cy + 20 }
    );
    edges.push({ a: core.id, b: 'me', strength: 1, kind: 1 });

    // Neighbors look like this Direct's ring (sim degree 1) but stay person.degree 2
    // so Orbit "Ask for intro" requests an intro instead of re-drilling.
    const theirs = liveDrillNeighbors(egoId, egoPerson.firstName || 'Friend');
    theirs.forEach((p, i) => {
      const ang = (i / Math.max(theirs.length, 1)) * Math.PI * 2 - Math.PI / 2;
      addNode(
        {
          ...p,
          degree: 2,
          viaId: egoId,
          via: egoPerson.firstName,
          layer: p.layer === 'known' ? 'known' : 'circle',
        },
        1,
        {
          viaName: egoPerson.firstName,
          x: cx + Math.cos(ang) * 120,
          y: cy + Math.sin(ang) * 120,
        }
      );
      edges.push({ a: core.id, b: p.id, strength: 1, kind: 1 });
    });

    return { nodes, edges, egoName: egoPerson.firstName };
  }

  // —— Root: Circle Directs (green) + Known (gray) + empty invite seats ——
  const settled = placeSettledRoot(rootDirects, rootKnown, cx, cy);
  const core = addNode({ ...you, id: 'me' }, 0, { x: cx, y: cy });
  rootDirects.forEach((p) => {
    const pos = settled.directPos.get(p.id);
    addNode(
      { ...p, degree: 1, layer: 'circle' },
      1,
      pos ? { x: pos.x, y: pos.y } : undefined
    );
    edges.push({ a: core.id, b: p.id, strength: 1, kind: 1 });
  });
  rootKnown.forEach((p) => {
    const pos = settled.knownPos.get(p.id);
    const n = addNode(
      { ...p, degree: 1, layer: 'known' },
      1,
      pos ? { x: pos.x, y: pos.y } : undefined
    );
    n.r = 26;
    n.z = 0.45;
    edges.push({ a: core.id, b: p.id, strength: 0.55, kind: 2 });
  });

  // Empty dotted seats with faint spokes — tap opens Add (Known / Circle).
  const filled = rootDirects.length + rootKnown.length;
  const emptyCount = Math.max(3, Math.min(6, 8 - filled));
  const R_EMPTY = 155;
  const emptyBias = Math.PI / 5;
  for (let i = 0; i < emptyCount; i++) {
    const ang =
      (i / Math.max(emptyCount, 1)) * Math.PI * 2 - Math.PI / 2 + emptyBias;
    const seat = emptySeatPerson(i);
    const n = addNode(seat, 1, {
      x: cx + Math.cos(ang) * R_EMPTY,
      y: cy + Math.sin(ang) * R_EMPTY,
    });
    n.empty = true;
    n.r = 28;
    n.z = 0.2;
    n.vx = 0;
    n.vy = 0;
    edges.push({ a: core.id, b: seat.id, strength: 0.2, kind: 3 });
  }

  return { nodes, edges, egoName: you.firstName || 'You' };
}

export function ForceNetworkGraph({
  size = 360,
  width,
  height,
  focusId,
  highlightId,
  mePerson,
  onFocusPerson,
  onOpenProfile,
  onInvite,
  includeReach = true,
}: Props) {
  const vw = Math.max(280, Math.floor(width ?? size));
  const vh = Math.max(280, Math.floor(height ?? size));
  const world = worldSizeFor(vw, vh);
  const [tick, setTick] = useState(0);
  const [cam, setCam] = useState<Cam>({ x: world / 2, y: world / 2, scale: 1 });
  /** null = full galaxy around you; otherwise drilled into that Direct id. */
  const [drillId, setDrillId] = useState<string | null>(
    focusId && focusId !== 'me' ? focusId : null
  );

  // Parent Orbit focus (Discover deep-link / profile intro) drives drill.
  useEffect(() => {
    const next = focusId && focusId !== 'me' ? focusId : null;
    setDrillId((cur) => (cur === next ? cur : next));
  }, [focusId]);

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
  const panOrigin = useRef<Cam | null>(null);
  /** Once a pinch starts, ignore pan until release — prevents dx/dy drift. */
  const pinchActiveRef = useRef(false);

  const graphKey = `galaxy-drill|${drillId || 'root'}|${includeReach}|${world}|${vw}x${vh}|${mePerson?.name || ''}`;
  const stars = useMemo(() => buildStars(world), [world]);
  /** After load/drill, keep forces asleep until user pans or taps. */
  const asleepRef = useRef(true);
  camRef.current = cam;

  const reloadGraph = (ego: string | null, preservePositions?: Map<string, { x: number; y: number }>) => {
    const built = buildGraph(ego, world, includeReach, mePerson);
    if (preservePositions) {
      built.nodes.forEach((n) => {
        const prev = preservePositions.get(n.id);
        if (prev) {
          n.x = prev.x;
          n.y = prev.y;
        }
      });
    }
    built.nodes.forEach((n) => {
      n.vx = 0;
      n.vy = 0;
      n.active = true;
    });
    simRef.current = { nodes: built.nodes, edges: built.edges };
    asleepRef.current = true;
  };

  useEffect(() => {
    reloadGraph(drillId);
    setCam({ x: world / 2, y: world / 2, scale: 1 });
    selectedIdRef.current = null;
    activeIdsRef.current = null;
    interactUntilRef.current = 0;
    camAnimRef.current = null;
    pendingDrillRef.current = undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional seed on key
  }, [graphKey]);

  const startCamAnim = (to: Cam, ms = 650) => {
    const now = Date.now();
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
    interactUntilRef.current = Date.now() + 900;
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
      pendingDrillRef.current = undefined;
      interactUntilRef.current = Date.now() + 400;
      startCamAnim({ x: cx, y: cy, scale: 1.05 }, 400);
    }, 620);
  };

  const exitDrill = () => {
    const cx = world / 2;
    const cy = world / 2;
    pendingDrillRef.current = null;
    activeIdsRef.current = null;
    selectedIdRef.current = 'me';
    interactUntilRef.current = Date.now() + 500;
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
      interactUntilRef.current = Date.now() + 350;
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
      nodes.forEach((n) => {
        if (n.empty) {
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
  }, [world]);

  const clearPinch = () => {
    pinch0.current = null;
    pinchCam.current = null;
    pinchActiveRef.current = false;
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (e, g) =>
          e.nativeEvent.touches.length >= 2 || Math.abs(g.dx) + Math.abs(g.dy) > 12,
        onMoveShouldSetPanResponderCapture: (e, g) =>
          e.nativeEvent.touches.length >= 2 || Math.abs(g.dx) + Math.abs(g.dy) > 14,
        onPanResponderGrant: (e) => {
          camAnimRef.current = null;
          panOrigin.current = { ...camRef.current };
          if (e.nativeEvent.touches.length >= 2) {
            const [a, b] = e.nativeEvent.touches;
            pinchActiveRef.current = true;
            pinch0.current = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
            // Freeze world focus — pinch must never translate the camera.
            pinchCam.current = {
              x: camRef.current.x,
              y: camRef.current.y,
              scale: camRef.current.scale,
            };
          } else {
            clearPinch();
            // One-finger pan may wake the sim; pinch must not.
            asleepRef.current = false;
          }
        },
        onPanResponderMove: (e, g) => {
          const touches = e.nativeEvent.touches;
          if (touches.length >= 2) {
            const [a, b] = touches;
            const d = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
            pinchActiveRef.current = true;
            camAnimRef.current = null;
            // Ignore tiny spans — noisy ratio when fingers are nearly together.
            if (!pinch0.current || pinch0.current < 24 || !pinchCam.current) {
              pinch0.current = Math.max(d, 1);
              pinchCam.current = {
                x: camRef.current.x,
                y: camRef.current.y,
                scale: camRef.current.scale,
              };
              return;
            }
            // Soften pinch: finger distance change maps at ~30% strength (not 1:1).
            const PINCH_SENSITIVITY = 0.3;
            const SCALE_MIN = 0.55;
            const SCALE_MAX = 1.85;
            const MAX_STEP = 0.06; // ≤6% scale change per move event
            const rawRatio = d / pinch0.current;
            const eased = 1 + (rawRatio - 1) * PINCH_SENSITIVITY;
            let nextScale = pinchCam.current.scale * eased;
            const cur = camRef.current.scale;
            nextScale = Math.min(cur * (1 + MAX_STEP), Math.max(cur * (1 - MAX_STEP), nextScale));
            nextScale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, nextScale));
            // Scale only — lock x/y for the entire pinch gesture.
            setCam({
              x: pinchCam.current.x,
              y: pinchCam.current.y,
              scale: nextScale,
            });
            return;
          }
          // After a pinch in this gesture, ignore leftover dx/dy (would shove the graph).
          if (pinchActiveRef.current) {
            return;
          }
          asleepRef.current = false;
          const origin = panOrigin.current || camRef.current;
          const s = origin.scale || 1;
          setCam({
            x: origin.x - g.dx / s,
            y: origin.y - g.dy / s,
            scale: origin.scale,
          });
        },
        onPanResponderRelease: () => {
          clearPinch();
          panOrigin.current = null;
        },
        onPanResponderTerminate: () => {
          clearPinch();
          panOrigin.current = null;
        },
      }),
    []
  );

  void tick;
  const sim = simRef.current;
  const nodes = sim?.nodes || [];
  const edges = sim?.edges || [];
  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes, tick]);
  const frozen = activeIdsRef.current;

  const wake = () => {
    asleepRef.current = false;
  };

  const onNodePress = (n: SimNode) => {
    wake();
    // Back: center ego or "You" while drilled → full galaxy.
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
    interactUntilRef.current = Date.now() + 400;
    sim?.nodes.forEach((node) => {
      node.vx *= 0.05;
      node.vy *= 0.05;
    });
    onOpenProfile(n.person);
  };

  const sorted = [...nodes].sort((a, b) => a.z - b.z);
  const t = tick * 0.032;

  return (
    <View style={[styles.viewport, { width: vw, height: vh }]} {...pan.panHandlers}>
      <View
        style={{
          width: world,
          height: world,
          // Top-left origin is required: RN's default center origin makes scale
          // shove the camera focus sideways when zooming (looks like "push away").
          transformOrigin: 'top left',
          transform: [
            { translateX: vw / 2 - cam.x * cam.scale },
            { translateY: vh / 2 - cam.y * cam.scale },
            { scale: cam.scale },
          ],
        }}
      >
        <Svg width={world} height={world} style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* No opaque fill — Orbit screen gradients show through (zero panel seam). */}
          {stars.map((s, i) => (
            <Circle key={`st-${i}`} cx={s.x} cy={s.y} r={s.r} fill="#F5ECDC" opacity={s.o * 0.85} />
          ))}

          {edges.map((e, i) => {
            const a = byId[e.a];
            const b = byId[e.b];
            if (!a || !b) return null;
            // Hide edges to frozen nodes during transition so the web doesn't thrash visually.
            if (frozen && (!frozen.has(a.id) || !frozen.has(b.id))) {
              return (
                <Path
                  key={`fe-${i}`}
                  d={quadPath(a.x, a.y, b.x, b.y, 0.08)}
                  stroke="rgba(156,163,175,0.25)"
                  strokeWidth={0.7}
                  strokeDasharray="3 7"
                  fill="none"
                  opacity={0.12}
                />
              );
            }
            const hot = !!highlightId && (a.id === highlightId || b.id === highlightId);
            const isDirect = e.kind === 1;
            const isEmptySpoke = e.kind === 3;
            const bend = (isDirect ? 0.05 : 0.1) + Math.sin(t * 0.35 + i) * 0.015;
            return (
              <Path
                key={`fe-${i}`}
                d={quadPath(a.x, a.y, b.x, b.y, isEmptySpoke ? 0.04 : bend)}
                stroke={
                  hot
                    ? Colors.accent
                    : isEmptySpoke
                      ? 'rgba(196,165,116,0.35)'
                      : isDirect
                        ? ORBIT_LAYER_RING.circle
                        : 'rgba(156,163,175,0.85)'
                }
                strokeWidth={hot ? 2.4 : isEmptySpoke ? 1 : isDirect ? 1.7 : 0.95}
                strokeDasharray={isDirect ? undefined : isEmptySpoke ? '2 8' : '4 6'}
                fill="none"
                opacity={hot ? 0.95 : isEmptySpoke ? 0.28 : isDirect ? 0.5 : 0.2}
                strokeLinecap="round"
              />
            );
          })}
        </Svg>

        {sorted.map((n) => {
          if (n.empty) {
            const draw = 36;
            const hit = 48;
            return (
              <Pressable
                key={n.id}
                onPress={() => onInvite?.()}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Add someone"
                style={{
                  position: 'absolute',
                  left: n.x - hit / 2,
                  top: n.y - hit / 2,
                  width: hit,
                  height: hit,
                  zIndex: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: 0.7,
                }}
              >
                <View
                  pointerEvents="none"
                  style={[
                    styles.node,
                    styles.emptySeat,
                    {
                      width: draw,
                      height: draw,
                      borderRadius: draw / 2,
                    },
                  ]}
                >
                  <Text style={styles.emptyPlus}>+</Text>
                </View>
              </Pressable>
            );
          }

          const isKnown = n.person.layer === 'known';
          const isCircleDirect = n.degree === 1 && !isKnown;
          const isSecond = n.degree === 2;
          const draw = n.r * (isKnown || isSecond ? 0.92 : 0.88 + n.z * 0.22);
          const hit = Math.max(draw, isKnown || isSecond ? 40 : 48);
          const hot = highlightId === n.id || selectedIdRef.current === n.id;
          const hidden = isIdentityHidden(n.person);
          const isFrozen = !!(frozen && !frozen.has(n.id));
          const ring = hot
            ? Colors.accent
            : n.degree === 0
              ? Colors.accent
              : isKnown
                ? ORBIT_LAYER_RING.known
                : isCircleDirect
                  ? ORBIT_LAYER_RING.circle
                  : 'rgba(156,163,175,0.7)';

          return (
            <Pressable
              key={n.id}
              onPress={() => onNodePress(n)}
              hitSlop={10}
              disabled={isFrozen}
              accessibilityRole="button"
              accessibilityLabel={n.person.firstName || n.person.name || 'Person'}
              style={{
                position: 'absolute',
                left: n.x - hit / 2,
                top: n.y - hit / 2,
                width: hit,
                height: hit,
                zIndex:
                  Math.round(15 + n.z * 70) +
                  (n.degree === 0 ? 50 : isCircleDirect ? 20 : isKnown ? 8 : 0),
                alignItems: 'center',
                justifyContent: 'center',
                opacity: isFrozen
                  ? 0.18
                  : n.degree === 0
                    ? 1
                    : isCircleDirect
                      ? 0.95
                      : isKnown
                        ? 0.62
                        : 0.42,
              }}
            >
              <View
                pointerEvents="none"
                style={[
                  styles.node,
                  {
                    width: draw,
                    height: draw,
                    borderRadius: draw / 2,
                    borderColor: ring,
                    borderWidth: n.degree === 0 ? 2.5 : isCircleDirect ? 2 : 1.1,
                    borderStyle: isKnown ? 'dashed' : 'solid',
                    backgroundColor: hidden ? '#1E1E2A' : Colors.bgElevated,
                    shadowColor:
                      isCircleDirect || n.degree === 0 ? Colors.accent : '#64748B',
                    shadowOpacity: isFrozen
                      ? 0
                      : isCircleDirect || n.degree === 0
                        ? 0.45
                        : 0.12,
                    shadowRadius: isCircleDirect || n.degree === 0 ? 10 : 4,
                  },
                ]}
              >
                {hidden ? (
                  <Text style={styles.q}>?</Text>
                ) : (
                  <Image
                    source={avatarSource(n.person.photo)}
                    style={[styles.photo, (isKnown || isSecond) && styles.photoDim]}
                  />
                )}
              </View>
              {n.degree === 0 || isCircleDirect || (isKnown && !isFrozen) || hot ? (
                <Text
                  style={isKnown ? styles.labelDim : styles.label}
                  numberOfLines={1}
                  pointerEvents="none"
                >
                  {n.person.firstName}
                </Text>
              ) : isSecond && (hot || n.z > 0.4) && !isFrozen ? (
                <Text style={styles.labelDim} numberOfLines={1} pointerEvents="none">
                  {n.viaName ? `via ${n.viaName}` : n.person.firstName}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {drillId ? (
        <Pressable style={styles.backChip} onPress={exitDrill} hitSlop={8} accessibilityLabel="Back">
          <Text style={styles.backTxt}>←</Text>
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
  emptySeat: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(196,165,116,0.55)',
    backgroundColor: 'rgba(28,25,22,0.35)',
  },
  emptyPlus: {
    color: 'rgba(196,165,116,0.85)',
    fontSize: 22,
    fontWeight: '300',
    marginTop: -1,
  },
  photo: { width: '100%', height: '100%', borderRadius: 999 },
  photoDim: { opacity: 0.72 },
  q: { color: '#F8FAFC', fontWeight: '700', fontSize: 16 },
  label: {
    marginTop: 4,
    color: 'rgba(245,236,220,0.95)',
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    width: 88,
    textAlign: 'center',
    textShadowColor: 'rgba(2,6,23,0.9)',
    textShadowRadius: 5,
  },
  labelDim: {
    marginTop: 3,
    color: 'rgba(168,162,158,0.75)',
    fontFamily: Fonts.sansMedium,
    fontSize: 9,
    width: 84,
    textAlign: 'center',
  },
  backChip: {
    position: 'absolute',
    top: 12,
    left: 12,
    zIndex: 40,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(28,25,22,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(196,165,116,0.35)',
  },
  backTxt: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 18,
    marginTop: -1,
  },
});
