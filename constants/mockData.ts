import { Linking } from 'react-native';
import { defaultAvatar, hasRealPhoto, isGeneratedPhoto } from '@/lib/avatars';
import { locationStateAbbr as usStateAbbr } from '@/lib/usLocations';

export { defaultAvatar, hasRealPhoto, isGeneratedPhoto };

export type Degree = 0 | 1 | 2 | 3;

export type ContactChannel = 'whatsapp' | 'linkedin' | 'email' | 'imessage' | 'discord' | 'mycircle';

export type Person = {
  id: string;
  name: string;
  firstName: string;
  profession: string;
  location: string;
  interests: string[];
  /** Professional skills / services — shown first on orbit profiles. */
  skills?: string[];
  bio: string;
  degree: Degree;
  via?: string;
  viaId?: string;
  /** All 1st-circle mutuals who can introduce you to this person (Discover lists one Ask row each). */
  bridges?: { id: string; name: string }[];
  verified?: boolean;
  color: string;
  initials: string;
  photo: string;
  category?: SavedCategory;
  /** How they prefer intro messages to arrive */
  contactChannel?: ContactChannel;
  contactHandle?: string;
  /** Who can discover them */
  discoverable?: 'direct' | 'extended' | 'hidden';
  showProfession?: boolean;
  showLocation?: boolean;
  /**
   * Ghost to 2nd: friends-of-friends see “Confidential” instead of name/profession.
   * Controlled later via Privacy settings.
   */
  ghostToSecond?: boolean;
  /** Identity hidden. Profession stays visible. */
  confidential?: boolean;
  /**
   * Two-layer model: soft Known vs hard Circle.
   * Default / omitted = circle. Known appear dimmer/dashed and can't be intro bridges.
   * Second-degree people are always hard-add full nodes (name, role, city, path).
   */
  layer?: 'known' | 'circle';
  /** Optional provenance for intro context cards. */
  howWeMet?: string;
  metAt?: number;
  source?: 'contacts' | 'search' | 'manual' | 'invite' | 'ble' | 'qr' | 'phrase' | 'link';
  /** Digits for soft-Known pending (not on Circle yet). Cleared when they join. */
  pendingPhone?: string;
};

/** Interests that read as personal/social — keep dimmer than role/skills. */
const SOCIAL_INTEREST_RE =
  /^(coffee|film|running|climbing|jazz|music|nightlife|yoga|food|cocktails|wine|travel|dogs|cats|hiking|gaming|sports|soccer|basketball|cooking|art|books|reading|dance|parties|friends)$/i;

export function isSocialInterest(tag: string) {
  return SOCIAL_INTEREST_RE.test(tag.trim());
}

/** Role-first tags for orbit cards (skills, else non-social interests). */
export function personSkills(person: Person): string[] {
  if (person.skills?.length) return person.skills.slice(0, 4);
  return (person.interests || []).filter((i) => !isSocialInterest(i)).slice(0, 4);
}

export function personSocialInterests(person: Person): string[] {
  return (person.interests || []).filter((i) => isSocialInterest(i)).slice(0, 3);
}

/** Stable portrait URLs (no API key). */
export function portrait(kind: 'men' | 'women', n: number) {
  return `https://randomuser.me/api/portraits/${kind}/${n}.jpg`;
}

export function initialsFromName(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'YO';
}

export type SavedCategory =
  | 'Automotive'
  | 'Home Services'
  | 'Hair & Beauty'
  | 'Professional'
  | 'Restaurants & Bars'
  | 'Sports & Hobbies'
  | 'Other';

/**
 * Intro loops:
 * - ask_bridge: 2nd-degree — ask mutual to intro you TO this person
 * - ask_her_circle: 1st — ask them to intro you to someone in THEIR 1st
 * - offer_help: 1st — offer help (note only)
 * - introduce_her: 1st — offer someone from YOUR 1st to them
 *
 * Channel reveal ≠ Circle 1st connection. Target can share contact while staying out of your orbit.
 */
export type IntroKind = 'ask_bridge' | 'ask_her_circle' | 'offer_help' | 'introduce_her';

export type IntroStatus =
  | 'pending'
  | 'awaiting_target'
  | 'channel_open'
  | 'accepted'
  | 'declined';

export type IntroViewerRole = 'requester' | 'bridge' | 'target';

export type IntroRequest = {
  id: string;
  type: 'received' | 'sent';
  kind: IntroKind;
  fromName: string;
  fromId?: string;
  /** Person you want to meet / who receives the offer */
  toName: string;
  toId: string;
  /** Bridge (e.g. Misha) when asking through someone */
  bridgeName?: string;
  bridgeId?: string;
  /** Optional note — only used for offer_help */
  reason: string;
  mutual: string;
  status: IntroStatus;
  /** Target shared preferred contact — still not a 1st-circle connection */
  channelRevealed?: boolean;
  targetConfidential?: boolean;
  /** Epoch ms when the intro request was sent (used for 5-per-5-day rate limit). */
  createdAt?: number;
  /** Server-assigned role for the current viewer (bridge vs target vs requester). */
  viewerRole?: IntroViewerRole;
};

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  time: string;
  personId?: string;
  unread: boolean;
  action?: 'connect' | 'intro' | 'note' | 'invite_confirm';
  askId?: string;
};

/** Old “not in your 1st circle” copy. The bridge gets a link notice instead. */
export function isBridgeContactNotice(n: AppNotification, intros: IntroRequest[]): boolean {
  if (!n.askId || n.askId.startsWith('note_')) return false;
  const intro = intros.find((i) => i.id === n.askId);
  if (!intro || intro.viewerRole !== 'bridge') return false;
  return /preferred contact|1st circle|write them/i.test(n.body) || n.title === 'Contact shared';
}

/** Show the requester “Surya accepted your intro.” instead of the old circle line. */
export function polishNotification(n: AppNotification, intros: IntroRequest[]): AppNotification {
  if (!/1st circle|preferred contact/i.test(n.body || '')) return n;
  const intro = n.askId ? intros.find((i) => i.id === n.askId) : undefined;
  if (!intro || intro.viewerRole === 'bridge') return n;
  const who = (intro.toName || '').trim().split(/\s+/)[0] || 'They';
  return {
    ...n,
    title: 'Introduction',
    body: `${who} accepted your intro.`,
    action: 'note',
    personId: n.personId || intro.toId,
  };
}

/** Where a notification tap should open a Circle Note, if it should. */
export function noteOpenForNotification(
  n: AppNotification,
  intros: IntroRequest[]
): { threadId: string } | { peerId: string; introId?: string } | null {
  if (n.askId?.startsWith('note_')) return { threadId: n.askId };
  const intro = n.askId ? intros.find((i) => i.id === n.askId) : undefined;
  const accepted =
    n.action === 'note' ||
    n.title === 'Contact shared' ||
    n.title === 'Introduction accepted';
  if (!accepted) return null;
  const peerId = n.personId || (intro?.viewerRole === 'requester' ? intro.toId : undefined);
  if (!peerId) return null;
  return { peerId, introId: intro?.id };
}

/** Actionable received intros for the current viewer (badge + Approve / Share). */
export function isActionableReceivedIntro(i: IntroRequest): boolean {
  if (i.type !== 'received') return false;
  if (i.status === 'pending') {
    return i.viewerRole !== 'target';
  }
  if (i.status === 'awaiting_target') {
    return i.viewerRole === 'target';
  }
  return false;
}

export const ME: Person = {
  id: 'me',
  name: 'You',
  firstName: 'You',
  profession: 'Member',
  location: '',
  interests: [],
  bio: 'Building meaningful connections in the real world. Your circle is your world.',
  degree: 0,
  color: '#FFFFFF',
  initials: 'YO',
  photo: defaultAvatar('circle-member'),
};

/** Everyone’s first connection — the Founder of the app. */
export const FOUNDER: Person = {
  id: 'founder',
  name: 'Founder of the app',
  firstName: 'Founder',
  profession: 'Founder of Circle',
  location: 'New York',
  interests: ['Circle', 'Intros', 'Community'],
  bio: 'Built Circle so invisible connections become visible. You’re in the first 10k.',
  degree: 1,
  color: '#A78BFA',
  initials: 'FA',
  photo: defaultAvatar(),
  verified: true,
};

/** Live circle for a signed-in member (orbit + list). Empty until API / Known fills. */
export const MY_CIRCLE: Person[] = [];

const PHANTOM = (
  profession: string,
  id: string,
  color: string,
  location: string
): Person => ({
  id,
  name: 'Confidential',
  firstName: 'Confidential',
  profession,
  location,
  interests: [],
  bio: `Identity withheld. ${profession} in ${location}.`,
  degree: 2,
  via: undefined,
  viaId: undefined,
  color,
  initials: '?',
  photo: '',
  confidential: true,
  showProfession: true,
  showLocation: true,
});

/** Founder’s circle. Names stay confidential. Profession and city are public. */
export const FOUNDER_CONTACTS: Person[] = [
  PHANTOM('Wealth Manager', 'ph-wealth', '#FDE68A', 'New York'),
  PHANTOM('Banker', 'ph-banker', '#67E8F9', 'New York'),
  PHANTOM('Sales and Trading Analyst', 'ph-st', '#A78BFA', 'New York'),
  PHANTOM('Software Engineer', 'ph-swe', '#34D399', 'San Francisco'),
  PHANTOM('Forward Deployment Analyst', 'ph-fda', '#F9A8D4', 'London'),
  PHANTOM('General Counsel', 'ph-counsel', '#FDBA74', 'New York'),
  PHANTOM('Venture Investor', 'ph-vc', '#C4B5FD', 'New York'),
  PHANTOM('Operator', 'ph-operator', '#93C5FD', 'Austin'),
  PHANTOM('Product Manager', 'ph-pm', '#FCA5A5', 'Seattle'),
  PHANTOM('Creative Director', 'ph-creative', '#FCD34D', 'Los Angeles'),
  PHANTOM('Policy Advisor', 'ph-policy', '#A5B4FC', 'Washington DC'),
  PHANTOM('Sports Agent', 'ph-agent', '#6EE7B7', 'Miami'),
];

export const PEOPLE: Person[] = [
  FOUNDER,
  ...FOUNDER_CONTACTS,
  {
    id: 'misha',
    name: 'Misha Volkov',
    firstName: 'Misha',
    profession: 'Logo Designer',
    location: 'Brooklyn, NYC',
    interests: ['Design', 'Coffee', 'Film'],
    skills: ['Brand identity', 'Wordmarks', 'Startup kits'],
    bio: 'Designs marks founders ship with — clear, memorable, fast.',
    degree: 1,
    color: '#A78BFA',
    initials: 'MV',
    photo: portrait('women', 44),
    verified: true,
    category: 'Professional',
  },
  {
    id: 'james',
    name: 'James Chen',
    firstName: 'James',
    profession: 'Venture Capital',
    location: 'Manhattan, NYC',
    interests: ['Startups', 'Markets', 'Running'],
    skills: ['Seed intros', 'Fundraising', 'Operator network'],
    bio: 'Investing in founders who care about craft.',
    degree: 1,
    color: '#818CF8',
    initials: 'JC',
    photo: portrait('men', 11),
    verified: true,
    category: 'Professional',
  },
  {
    id: 'alex',
    name: 'Alex Rivera',
    firstName: 'Alex',
    profession: 'Web Designer',
    location: 'Brooklyn, NYC',
    interests: ['Climbing', 'Jazz', 'AI'],
    skills: ['Marketing sites', 'Webflow', 'Framer'],
    bio: 'Ships clean sites for teams that need to look real, fast.',
    degree: 1,
    color: '#C4B5FD',
    initials: 'AR',
    photo: portrait('men', 22),
    category: 'Professional',
  },
  {
    id: 'michael',
    name: 'Michael Torres',
    firstName: 'Michael',
    profession: 'Bartender',
    location: 'Brooklyn, NYC',
    interests: ['Cocktails', 'Music', 'Nightlife'],
    bio: 'Knows every great bar stool conversation in Brooklyn.',
    degree: 1,
    color: '#67E8F9',
    initials: 'MT',
    photo: portrait('men', 36),
    category: 'Restaurants & Bars',
  },
  {
    id: 'nina',
    name: 'Nina Alvarez',
    firstName: 'Nina',
    profession: 'Freelance Ads',
    location: 'Brooklyn, NYC',
    interests: ['Community', 'Music', 'Food'],
    skills: ['Meta ads', 'Creative testing', 'Growth sprints'],
    bio: 'Small-team ad partner — creative, media, and honest readouts.',
    degree: 1,
    color: '#FB7185',
    initials: 'NA',
    photo: portrait('women', 17),
    category: 'Professional',
  },
  {
    id: 'omar',
    name: 'Omar Hassan',
    firstName: 'Omar',
    profession: 'Journalist',
    location: 'Manhattan, NYC',
    interests: ['Reporting', 'Cities', 'Coffee'],
    skills: ['Profiles', 'City desk', 'Founder stories'],
    bio: 'Writes about the people behind the headlines.',
    degree: 1,
    color: '#38BDF8',
    initials: 'OH',
    photo: portrait('men', 45),
    verified: true,
    category: 'Professional',
  },
  {
    id: 'tara',
    name: 'Tara Singh',
    firstName: 'Tara',
    profession: 'Physical Therapist',
    location: 'Jersey City',
    interests: ['Health', 'Running', 'Yoga'],
    skills: ['Sports rehab', 'Desk athletes', 'Post-op'],
    bio: 'Helps people move without fear again.',
    degree: 1,
    color: '#4ADE80',
    initials: 'TS',
    photo: portrait('women', 55),
    category: 'Professional',
  },
  {
    id: 'daniel',
    name: 'Daniel Roberts',
    firstName: 'Daniel',
    profession: 'Investment Banking',
    location: 'NYC',
    interests: ['Markets', 'Soccer', 'Wine'],
    bio: 'Numbers by day, Real Madrid by night.',
    degree: 1,
    color: '#A5B4FC',
    initials: 'DR',
    photo: portrait('men', 52),
    verified: true,
    category: 'Professional',
  },
  {
    id: 'sarah',
    name: 'Sarah Kim',
    firstName: 'Sarah',
    profession: 'Brand Strategist',
    location: 'Manhattan, NYC',
    interests: ['Branding', 'Travel', 'Art'],
    bio: 'Helps brands sound like people again.',
    degree: 1,
    color: '#DDD6FE',
    initials: 'SK',
    photo: portrait('women', 65),
  },
  {
    id: 'emily',
    name: 'Emily Park',
    firstName: 'Emily',
    profession: 'Physician',
    location: 'Upper East Side',
    interests: ['Medicine', 'Yoga', 'Cooking'],
    bio: 'Evidence-based care with a human touch.',
    degree: 1,
    color: '#93C5FD',
    initials: 'EP',
    photo: portrait('women', 28),
    verified: true,
  },
  {
    id: 'rahul',
    name: 'Rahul Mehta',
    firstName: 'Rahul',
    profession: 'Entrepreneur',
    location: 'Queens, NYC',
    interests: ['Startups', 'Cars', 'Cricket'],
    bio: 'Serial builder with a soft spot for classic cars.',
    degree: 1,
    color: '#F0ABFC',
    initials: 'RM',
    photo: portrait('men', 75),
  },
  {
    id: 'lena',
    name: 'Lena Ortiz',
    firstName: 'Lena',
    profession: 'Startup Lawyer',
    location: 'New York',
    interests: ['Law', 'Startups', 'Contracts'],
    skills: ['Incorporation', 'SAFE notes', 'IP basics'],
    bio: 'Counsel for early companies. Reach her through a mutual — not a cold email.',
    degree: 2,
    via: 'A mutual',
    viaId: 'demo-mutual',
    color: '#FDE68A',
    initials: 'LO',
    photo: defaultAvatar('lena-ortiz-lawyer'),
    verified: true,
    category: 'Professional',
  },
  {
    id: 'david',
    name: 'David Patel',
    firstName: 'David',
    profession: 'Automotive Specialist',
    location: 'NYC',
    interests: ['Cars', 'Motorsport', 'Coffee'],
    bio: 'Makes machines feel new again.',
    degree: 2,
    via: 'Rahul',
    viaId: 'rahul',
    color: '#22D3EE',
    initials: 'DP',
    photo: portrait('men', 41),
    verified: true,
    category: 'Automotive',
  },
  {
    id: 'sophie',
    name: 'Sophie Chen',
    firstName: 'Sophie',
    profession: 'Photographer',
    location: 'NYC',
    interests: ['Photography', 'Travel', 'Film'],
    bio: 'Captures the quiet moments between people.',
    degree: 2,
    via: 'Misha',
    viaId: 'misha',
    color: '#67E8F9',
    initials: 'SC',
    photo: portrait('women', 33),
    category: 'Other',
  },
  {
    id: 'chris',
    name: 'Chris Nguyen',
    firstName: 'Chris',
    profession: 'Chef',
    location: 'Lower East Side',
    interests: ['Food', 'Wine', 'Markets'],
    bio: 'Seasonal cooking with neighborhood energy.',
    degree: 2,
    via: 'Michael',
    viaId: 'michael',
    color: '#5EEAD4',
    initials: 'CN',
    photo: portrait('men', 18),
    category: 'Restaurants & Bars',
  },
  {
    id: 'jessica',
    name: 'Jessica Lee',
    firstName: 'Jessica',
    profession: 'UX Researcher',
    location: 'Manhattan, NYC',
    interests: ['Research', 'Books', 'Hiking'],
    bio: 'Turns human stories into product decisions.',
    degree: 2,
    via: 'Alex',
    viaId: 'alex',
    color: '#7DD3FC',
    initials: 'JL',
    photo: portrait('women', 47),
  },
  {
    id: 'andrew',
    name: 'Andrew Blake',
    firstName: 'Andrew',
    profession: 'Architect',
    location: 'Brooklyn, NYC',
    interests: ['Architecture', 'Design', 'Cycling'],
    bio: 'Spaces that invite people to stay.',
    degree: 2,
    via: 'Sarah',
    viaId: 'sarah',
    color: '#A5F3FC',
    initials: 'AB',
    photo: portrait('men', 29),
  },
  {
    id: 'olivia',
    name: 'Olivia Martin',
    firstName: 'Olivia',
    profession: 'Real Estate Agent',
    location: 'Manhattan',
    interests: ['Real Estate', 'Interiors', 'Art'],
    bio: 'Helps people find a place that feels like theirs.',
    degree: 2,
    via: 'James',
    viaId: 'james',
    color: '#99F6E4',
    initials: 'OM',
    photo: portrait('women', 12),
    verified: true,
    category: 'Professional',
  },
  {
    id: 'ryan',
    name: 'Ryan Cooper',
    firstName: 'Ryan',
    profession: 'Fitness Coach',
    location: 'Williamsburg',
    interests: ['Fitness', 'Nutrition', 'Soccer'],
    bio: 'Training that fits a real life.',
    degree: 2,
    via: 'Daniel',
    viaId: 'daniel',
    color: '#67E8F9',
    initials: 'RC',
    photo: portrait('men', 60),
    category: 'Sports & Hobbies',
  },
  {
    id: 'priya',
    name: 'Priya Sharma',
    firstName: 'Priya',
    profession: 'Data Scientist',
    location: 'Jersey City',
    interests: ['AI', 'Travel', 'Cooking'],
    bio: 'Finds signal in noisy systems.',
    degree: 2,
    via: 'Rahul',
    viaId: 'rahul',
    color: '#C4B5FD',
    initials: 'PS',
    photo: portrait('women', 21),
    verified: true,
  },
  {
    id: 'alex-morgan',
    name: 'Alex Morgan',
    firstName: 'Alex',
    profession: 'Hairstylist',
    location: 'Manhattan, NYC',
    interests: ['Beauty', 'Madrid', 'Music'],
    bio: 'Precision cuts with downtown energy.',
    degree: 2,
    via: 'Misha',
    viaId: 'misha',
    color: '#F9A8D4',
    initials: 'AM',
    photo: portrait('women', 68),
    verified: true,
    category: 'Hair & Beauty',
  },
  {
    id: 'kai',
    name: 'Kai Nakamura',
    firstName: 'Kai',
    profession: 'Industrial Designer',
    location: 'Brooklyn, NYC',
    interests: ['Design', 'Cycling', 'Tea'],
    bio: 'Shapes objects that disappear into daily life.',
    degree: 2,
    via: 'Misha',
    viaId: 'misha',
    color: '#7DD3FC',
    initials: 'KN',
    photo: portrait('men', 32),
  },
  {
    id: 'bella',
    name: 'Bella Rossi',
    firstName: 'Bella',
    profession: 'Sommelier',
    location: 'West Village',
    interests: ['Wine', 'Travel', 'Food'],
    bio: 'Pairs people as carefully as bottles.',
    degree: 2,
    via: 'Michael',
    viaId: 'michael',
    color: '#F0ABFC',
    initials: 'BR',
    photo: portrait('women', 39),
    category: 'Restaurants & Bars',
  },
  {
    id: 'diego',
    name: 'Diego Morales',
    firstName: 'Diego',
    profession: 'Film Producer',
    location: 'Los Angeles',
    interests: ['Film', 'Story', 'Music'],
    bio: 'Finds the right room for the right story.',
    degree: 2,
    via: 'Sarah',
    viaId: 'sarah',
    color: '#FDBA74',
    initials: 'DM',
    photo: portrait('men', 15),
    category: 'Other',
  },
  {
    id: 'hana',
    name: 'Hana Cho',
    firstName: 'Hana',
    profession: 'Nurse Practitioner',
    location: 'Queens, NYC',
    interests: ['Health', 'Family', 'Hiking'],
    bio: 'Quiet competence when it matters most.',
    degree: 2,
    via: 'Emily',
    viaId: 'emily',
    color: '#86EFAC',
    initials: 'HC',
    photo: portrait('women', 26),
    verified: true,
  },
  {
    id: 'marcus',
    name: 'Marcus Webb',
    firstName: 'Marcus',
    profession: 'Corporate Lawyer',
    location: 'Manhattan, NYC',
    interests: ['Law', 'Basketball', 'Jazz'],
    bio: 'Deals that leave everyone standing.',
    degree: 2,
    via: 'Omar',
    viaId: 'omar',
    color: '#FDE68A',
    initials: 'MW',
    photo: portrait('men', 57),
    verified: true,
    category: 'Professional',
  },
  {
    id: 'zoe',
    name: 'Zoe Bennett',
    firstName: 'Zoe',
    profession: 'Gallery Owner',
    location: 'Chelsea',
    interests: ['Art', 'Design', 'Travel'],
    bio: 'Opens walls for emerging voices.',
    degree: 2,
    via: 'Nina',
    viaId: 'nina',
    color: '#C4B5FD',
    initials: 'ZB',
    photo: portrait('women', 8),
  },
  {
    id: 'ph-coach',
    name: 'Confidential',
    firstName: 'Confidential',
    profession: 'Executive Coach',
    location: 'New York',
    interests: [],
    bio: 'Identity withheld. Executive Coach in New York, reached through Tara.',
    degree: 2,
    via: 'Tara',
    viaId: 'tara',
    color: '#94A3B8',
    initials: '?',
    photo: '',
    confidential: true,
    showProfession: true,
    showLocation: true,
  },
  {
    id: 'ph-chef',
    name: 'Confidential',
    firstName: 'Confidential',
    profession: 'Private Chef',
    location: 'Brooklyn',
    interests: [],
    bio: 'Identity withheld. Private Chef in Brooklyn, reached through Michael.',
    degree: 2,
    via: 'Michael',
    viaId: 'michael',
    color: '#64748B',
    initials: '?',
    photo: '',
    confidential: true,
    showProfession: true,
    showLocation: true,
  },
];

/** Sample circle shown before someone creates an account. */
export const DEMO_CIRCLE: Person[] = PEOPLE.filter((p) => p.degree === 1);

let circleMode: 'member' | 'demo' | 'founder' = 'member';

export function setCircleMode(mode: 'member' | 'demo' | 'founder') {
  circleMode = mode;
}

export function activeCircle(): Person[] {
  const known = knownNetwork.length
    ? knownNetwork
    : circleMode === 'demo'
      ? DEMO_KNOWN
      : [];
  if (circleMode === 'demo') {
    return [
      ...DEMO_CIRCLE.map((p) => ({ ...p, layer: (p.layer || 'circle') as 'circle' | 'known' })),
      ...known,
    ];
  }
  // Real mode: only API-backed people + Known soft-adds (no demo PEOPLE roster).
  if (liveNetwork.first.length || liveNetwork.second.length || circleMode === 'founder') {
    const first = liveNetwork.first.map((p) => ({
      ...p,
      degree: 1 as Degree,
      layer: (p.layer || 'circle') as 'circle' | 'known',
      via: undefined,
      viaId: undefined,
    }));
    return [...first, ...known];
  }
  // Empty network until API loads — never inject mock MY_CIRCLE.
  return [...known];
}

export function reachThroughCircle(): Person[] {
  if (circleMode === 'demo') {
    return [
      ...PEOPLE.filter((p) => p.degree === 2).map((p) => ({
        ...p,
        layer: 'circle' as const,
      })),
      // FoF through Known stay masked in demo too.
      ...KNOWN_SECOND.map((p) => ({
        ...p,
        layer: 'known' as const,
        confidential: true,
        ghostToSecond: true,
        name: p.profession || 'Confidential',
        firstName: 'Confidential',
        photo: '',
        initials: '?',
        bio: '',
        contactHandle: '',
      })),
    ];
  }
  const merged = new Map<string, Person>();
  for (const p of liveNetwork.second) {
    const next = { ...p, degree: 2 as Degree, layer: 'circle' as const };
    const prev = merged.get(p.id);
    if (!prev) {
      merged.set(p.id, next);
      continue;
    }
    merged.set(p.id, mergePersonBridges(prev, next));
  }
  return [...merged.values()];
}

export function discoverPool(): Person[] {
  if (circleMode === 'demo') {
    return PEOPLE.filter(
      (p) => (p.degree === 1 || p.degree === 2) && p.id !== 'founder'
    );
  }
  return livePeopleFlat().filter((p) => p.id !== 'founder' && p.id !== FOUNDER.id);
}

export const DISCOVER_IDS = [
  'alex-morgan',
  'daniel',
  'michael',
  'sophie',
  'david',
  'olivia',
];

export const DISCOVER_CATEGORIES = [
  'All',
  'Professionals',
  'Business',
  'Social',
  'Sports',
  'Food & Drink',
  'Creative',
  'Lifestyle',
] as const;

export const CATEGORY_MAP: Record<string, string[]> = {
  Professionals: ['daniel', 'olivia', 'priya', 'emily', 'james'],
  Business: ['james', 'daniel', 'rahul', 'olivia'],
  Social: ['misha', 'sarah', 'michael', 'alex-morgan'],
  Sports: ['ryan', 'daniel', 'rahul'],
  'Food & Drink': ['michael', 'chris'],
  Creative: ['sophie', 'misha', 'andrew', 'sarah'],
  Lifestyle: ['emily', 'olivia', 'alex-morgan'],
};

export const INITIAL_INTROS: IntroRequest[] = [];

/** Demo-only seed. Real accounts start with an empty inbox. */
export const DEMO_NOTIFICATIONS: AppNotification[] = FOUNDER_CONTACTS.slice(0, 4).map(
  (p, i) => ({
    id: `n-${p.id}`,
    title: p.profession,
    body: `Confidential · ${p.location}.`,
    time: ['2h ago', '5h ago', 'Yesterday', '2d ago'][i] || 'Recently',
    personId: p.id,
    unread: i < 2,
  })
);

export const INITIAL_NOTIFICATIONS: AppNotification[] = [];

/** Live members from the API (orbit + discover). Demo mode ignores this. */
let liveNetwork: { first: Person[]; second: Person[] } = { first: [], second: [] };

/** Soft Known layer (contacts / search). Managed by AppContext; merged into orbit. */
let knownNetwork: Person[] = [];

export function setLiveNetwork(next: { first: Person[]; second: Person[] }) {
  liveNetwork = {
    first: next.first || [],
    second: next.second || [],
  };
}

export function setKnownNetwork(people: Person[]) {
  knownNetwork = (people || []).map((p) => ({
    ...p,
    degree: 1 as Degree,
    layer: 'known' as const,
  }));
}

export function getLiveNetwork() {
  return liveNetwork;
}

export function getKnownNetwork(): Person[] {
  return knownNetwork;
}

export function livePeopleFlat(): Person[] {
  return [...liveNetwork.first, ...liveNetwork.second, ...knownNetwork];
}

/** One-tap “add five” suggestions for first-run Known fill. */
export const ADD_FIVE_SUGGESTIONS: Person[] = [
  {
    id: 'add5-riley',
    name: 'Riley Chen',
    firstName: 'Riley',
    profession: 'Product Designer',
    location: 'Brooklyn',
    interests: ['design', 'coffee'],
    bio: '',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Suggested',
    color: '#F9A8D4',
    initials: 'RC',
    photo: portrait('women', 12),
  },
  {
    id: 'add5-jordan',
    name: 'Jordan Blake',
    firstName: 'Jordan',
    profession: 'Engineer',
    location: 'Manhattan',
    interests: ['climbing'],
    bio: '',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Suggested',
    color: '#67E8F9',
    initials: 'JB',
    photo: portrait('men', 22),
  },
  {
    id: 'add5-aisha',
    name: 'Aisha Rahman',
    firstName: 'Aisha',
    profession: 'Teacher',
    location: 'Queens',
    interests: ['books'],
    bio: '',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Suggested',
    color: '#FDBA74',
    initials: 'AR',
    photo: portrait('women', 33),
  },
  {
    id: 'add5-nate',
    name: 'Nate Ortiz',
    firstName: 'Nate',
    profession: 'Chef',
    location: 'Brooklyn',
    interests: ['food'],
    bio: '',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Suggested',
    color: '#34D399',
    initials: 'NO',
    photo: portrait('men', 41),
  },
  {
    id: 'add5-priya',
    name: 'Priya Shah',
    firstName: 'Priya',
    profession: 'Attorney',
    location: 'Manhattan',
    interests: ['running'],
    bio: '',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Suggested',
    color: '#C4B5FD',
    initials: 'PS',
    photo: portrait('women', 55),
  },
];

/** Seed soft-adds for demo / offline — dimmer on orbit; their FoF are full hard-add nodes. */
export const DEMO_KNOWN: Person[] = [
  {
    id: 'known-jamie',
    name: 'Jamie Ortiz',
    firstName: 'Jamie',
    profession: 'Barista',
    location: 'Brooklyn',
    interests: ['coffee', 'vinyl'],
    bio: 'From your contacts — Known until you make it real.',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Contacts import',
    metAt: Date.now() - 40 * 24 * 60 * 60 * 1000,
    color: '#94A3B8',
    initials: 'JO',
    photo: portrait('women', 44),
  },
  {
    id: 'known-sam',
    name: 'Sam Okonkwo',
    firstName: 'Sam',
    profession: 'Photographer',
    location: 'Queens',
    interests: ['film', 'travel'],
    bio: 'Someone you already know — soft add.',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Contacts import',
    metAt: Date.now() - 70 * 24 * 60 * 60 * 1000,
    color: '#64748B',
    initials: 'SO',
    photo: portrait('men', 32),
  },
  {
    id: 'known-rina',
    name: 'Rina Park',
    firstName: 'Rina',
    profession: 'Yoga Instructor',
    location: 'Manhattan',
    interests: ['yoga', 'food'],
    bio: 'Known from search — upgrade with a proof when you meet.',
    degree: 1,
    layer: 'known',
    source: 'search',
    howWeMet: 'Search',
    metAt: Date.now() - 20 * 24 * 60 * 60 * 1000,
    color: '#78716C',
    initials: 'RP',
    photo: portrait('women', 68),
  },
];

/** Full 2nd-degree people reachable through Known soft-adds (hard-add nodes, not teasers). */
export const KNOWN_SECOND: Person[] = [
  {
    id: 'ks-maya',
    name: 'Maya Chen',
    firstName: 'Maya',
    profession: 'Interior Designer',
    location: 'Brooklyn',
    interests: ['design', 'coffee'],
    bio: 'Friend of Jamie — full profile on the path.',
    degree: 2,
    layer: 'circle',
    via: 'Jamie Ortiz',
    viaId: 'known-jamie',
    color: '#F9A8D4',
    initials: 'MC',
    photo: portrait('women', 21),
  },
  {
    id: 'ks-leo',
    name: 'Leo Grant',
    firstName: 'Leo',
    profession: 'Sound Engineer',
    location: 'Brooklyn',
    interests: ['music', 'nightlife'],
    bio: 'In Sam’s circle — name, role, city, and path visible.',
    degree: 2,
    layer: 'circle',
    via: 'Sam Okonkwo',
    viaId: 'known-sam',
    color: '#67E8F9',
    initials: 'LG',
    photo: portrait('men', 15),
  },
];

export const NEARBY_PEOPLE = [
  { id: 'alex-morgan', name: 'Alex Morgan', distance: '2 feet away', note: 'Ready to connect' },
  { id: 'jessica', name: 'Jessica Lee', distance: '4 feet away', note: 'Nearby now' },
];

export const MOCK_KEYWORDS = ['MADRID42', 'BROOKLYN15'];

export const SAVED_CATEGORIES: SavedCategory[] = [
  'Automotive',
  'Home Services',
  'Hair & Beauty',
  'Professional',
  'Restaurants & Bars',
  'Sports & Hobbies',
  'Other',
];

/** Live counts for profile / orbit chrome (demo expands; members use API network). */
export function getNetworkStats() {
  const direct = activeCircle().length;
  const extended = reachThroughCircle().length;
  return { direct, extended, total: direct + extended };
}

/** @deprecated Prefer getNetworkStats() — kept for older imports. */
export const NETWORK_STATS = {
  get direct() {
    return getNetworkStats().direct;
  },
  get extended() {
    return getNetworkStats().extended;
  },
};

/** Per-person contact / privacy overlays for the prototype */
const PROFILE_EXTRAS: Record<
  string,
  Partial<
    Pick<
      Person,
      | 'contactChannel'
      | 'contactHandle'
      | 'discoverable'
      | 'showProfession'
      | 'showLocation'
      | 'ghostToSecond'
    >
  >
> = {
  misha: { contactChannel: 'whatsapp', contactHandle: '+15551230001', discoverable: 'extended' },
  james: { contactChannel: 'linkedin', contactHandle: 'jameschen-vc', discoverable: 'extended' },
  daniel: { contactChannel: 'linkedin', contactHandle: 'daniel-roberts-ib', discoverable: 'direct' },
  'alex-morgan': { contactChannel: 'whatsapp', contactHandle: '+15551230088', discoverable: 'extended' },
  david: { contactChannel: 'imessage', contactHandle: '+15551230111', discoverable: 'extended', ghostToSecond: true },
  olivia: {
    contactChannel: 'email',
    contactHandle: 'olivia@martinrealty.nyc',
    discoverable: 'extended',
    ghostToSecond: true,
  },
  sophie: { contactChannel: 'imessage', contactHandle: '+15551230222', discoverable: 'extended', ghostToSecond: true },
  michael: { contactChannel: 'whatsapp', contactHandle: '+15551230444', discoverable: 'direct' },
  priya: { contactChannel: 'linkedin', contactHandle: 'priya-sharma-ds', discoverable: 'hidden', showProfession: true },
  rahul: { contactChannel: 'whatsapp', contactHandle: '+15551230555', discoverable: 'extended' },
};

/** Mutual contacts who can introduce you to this person (one Discover row each). */
export function personBridges(person: Person): { id: string; name: string }[] {
  const out: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  const push = (id?: string, name?: string) => {
    const key = id || name || '';
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ id: id || '', name: name || 'Mutual' });
  };
  for (const b of person.bridges || []) push(b.id, b.name);
  if (person.viaId || person.via) push(person.viaId, person.via);
  return out;
}

function mergePersonBridges(a: Person, b: Person): Person {
  const bridges = personBridges({ ...a, bridges: [...personBridges(a), ...personBridges(b)] });
  const primary = bridges[0];
  return {
    ...a,
    ...b,
    via: a.via || b.via || primary?.name,
    viaId: a.viaId || b.viaId || primary?.id || undefined,
    bridges: bridges.length ? bridges : undefined,
  };
}

export function enrichPerson(p: Person): Person {
  // Live API people: never invent handles or pull demo PROFILE_EXTRAS.
  if (p.id && !isMockPersonId(p.id) && p.id !== 'me' && p.id !== 'founder') {
    return {
      ...p,
      contactChannel: p.contactChannel || (p.degree === 1 ? 'mycircle' : undefined),
      discoverable: p.discoverable || 'extended',
      showProfession: p.showProfession ?? true,
      showLocation: p.showLocation ?? true,
    };
  }
  const extra = PROFILE_EXTRAS[p.id] || {};
  return {
    ...p,
    contactChannel: extra.contactChannel || p.contactChannel || 'mycircle',
    contactHandle: extra.contactHandle || p.contactHandle || p.firstName.toLowerCase(),
    discoverable: extra.discoverable || p.discoverable || (p.degree === 1 ? 'extended' : 'extended'),
    showProfession: extra.showProfession ?? p.showProfession ?? true,
    showLocation: extra.showLocation ?? p.showLocation ?? true,
    ghostToSecond: extra.ghostToSecond ?? p.ghostToSecond ?? false,
  };
}

/** True when this person should appear as Confidential to a 2nd-degree viewer. */
export function isGhostToSecond(p: Person): boolean {
  return p.degree === 2 && (!!p.ghostToSecond || !!p.confidential);
}

export function isConfidential(p: Person): boolean {
  return !!p.confidential;
}

/**
 * Identity hidden for this viewer: no photo, no name — only profession + region.
 * Covers Founder-style confidential nodes, ghost-to-second, and FoF through Known.
 */
export function isIdentityHidden(p: Person | null | undefined): boolean {
  if (!p) return false;
  if (isConfidential(p) || isGhostToSecond(p)) return true;
  // Seconds reached only through Known stay masked until that bridge is Circle.
  if (p.degree === 2 && p.layer === 'known') return true;
  return false;
}

/** Two-letter place abbr from a freeform location ("California" → CA). */
export function locationStateAbbr(location?: string | null): string | null {
  const us = usStateAbbr(location);
  if (us) return us;
  if (!location?.trim()) return null;
  const raw = location.trim();
  if (/^uk$/i.test(raw) || /^london$/i.test(raw)) return 'UK';
  return null;
}

/** Public line for identity-hidden people: "Wealth Manager · NY" */
export function privacyPublicLine(p: Person): string {
  const role = p.showProfession === false ? null : p.profession?.trim() || null;
  const region = p.showLocation === false ? null : locationStateAbbr(p.location);
  if (role && region) return `${role} · ${region}`;
  if (role) return role;
  if (region) return region;
  return 'Private';
}

export function getPerson(id: string): Person | undefined {
  if (id === 'me') return enrichPerson(ME);
  // Prefer live API network (includes real Surya after server link).
  const live = livePeopleFlat().find((x) => x.id === id);
  if (live) return enrichPerson(live);
  const knownHit = knownNetwork.find((x) => x.id === id);
  if (knownHit) return enrichPerson(knownHit);
  // Retired mock founder seed — only in demo mode.
  if (id === 'founder' || id === FOUNDER.id) {
    if (circleMode === 'demo') return enrichPerson(FOUNDER);
    return undefined;
  }
  if (circleMode === 'demo') {
    const p =
      PEOPLE.find((x) => x.id === id) ||
      DEMO_KNOWN.find((x) => x.id === id) ||
      ADD_FIVE_SUGGESTIONS.find((x) => x.id === id) ||
      KNOWN_SECOND.find((x) => x.id === id);
    return p ? enrichPerson(p) : undefined;
  }
  return undefined;
}

/** IDs that must never appear in live Known / Discover (demo seeds). */
export const MOCK_PERSON_IDS = new Set<string>([
  'founder',
  FOUNDER.id,
  ...ADD_FIVE_SUGGESTIONS.map((p) => p.id),
  ...DEMO_KNOWN.map((p) => p.id),
  ...KNOWN_SECOND.map((p) => p.id),
  ...PEOPLE.map((p) => p.id),
]);

export function isMockPersonId(id: string) {
  return MOCK_PERSON_IDS.has(id);
}

export function channelLabel(ch: ContactChannel): string {
  switch (ch) {
    case 'whatsapp':
      return 'WhatsApp';
    case 'linkedin':
      return 'LinkedIn';
    case 'email':
      return 'Email';
    case 'imessage':
      return 'iMessage';
    case 'discord':
      return 'Discord';
    default:
      return 'Circle';
  }
}

/** Warm note the bridge sends to the target after approving (opens in their preferred app). */
export function buildBridgeIntroMessage(
  bridgeName: string,
  requesterName: string,
  target: Person,
  reason?: string
) {
  const why = reason?.trim()
    ? `\n\nWhy: ${reason.trim()}`
    : '';
  return (
    `Hi ${target.firstName},\n\nI'd love to introduce you to ${requesterName} from my MyCircle.` +
    why +
    `\n\nHappy to connect you two if you're open to it.\n\n— ${bridgeName}`
  );
}

export function buildIntroMessage(from: string, mutual: string, target: Person, reason?: string) {
  return (
    reason?.trim() ||
    `Hi ${mutual.split(' ')[0]},\n\nWould you mind introducing me to ${target.name}? ` +
      `I found them through your circle on MyCircle` +
      (target.showProfession !== false ? ` — they're a ${target.profession}` : '') +
      (target.showLocation !== false ? ` in ${target.location}` : '') +
      `.\n\nThanks!\n${from}`
  );
}

/**
 * Opens the person's preferred third-party channel (WhatsApp, LinkedIn, email, iMessage).
 * MyCircle itself never hosts chat — it only hands off to their chosen app.
 */
export async function openPreferredChannel(
  person: Person,
  message: string,
  opts?: { subject?: string }
): Promise<'opened' | 'unavailable' | 'mycircle'> {
  const channel = person.contactChannel || 'mycircle';
  const handle = person.contactHandle || '';

  const tryOpen = async (url: string) => {
    try {
      const can = await Linking.canOpenURL(url);
      if (can) {
        await Linking.openURL(url);
        return true;
      }
    } catch {
      /* fall through */
    }
    return false;
  };

  if (channel === 'whatsapp') {
    const phone = handle.replace(/[^\d]/g, '');
    if (!phone) return 'unavailable';
    const ok = await tryOpen(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`);
    return ok ? 'opened' : 'unavailable';
  }

  if (channel === 'linkedin') {
    const slug = handle.replace(/^@/, '').trim();
    if (!slug) return 'unavailable';
    const ok = await tryOpen(`https://www.linkedin.com/in/${slug}`);
    return ok ? 'opened' : 'unavailable';
  }

  if (channel === 'email') {
    const subject = encodeURIComponent(opts?.subject || `Introduction — ${person.name}`);
    const ok = await tryOpen(
      `mailto:${handle}?subject=${subject}&body=${encodeURIComponent(message)}`
    );
    return ok ? 'opened' : 'unavailable';
  }

  if (channel === 'imessage') {
    const phone = handle.replace(/[^\d+]/g, '') || handle;
    // sms: works for Messages / iMessage handoff on device
    const ok = await tryOpen(`sms:${phone}&body=${encodeURIComponent(message)}`);
    return ok ? 'opened' : 'unavailable';
  }

  if (channel === 'discord') {
    const clean = handle.replace(/^@/, '').trim();
    const url = clean ? `https://discord.com/users/${encodeURIComponent(clean)}` : 'https://discord.com/app';
    const ok = await tryOpen(url);
    return ok ? 'opened' : 'unavailable';
  }

  return 'mycircle';
}

export function degreeLabel(degree: Degree): string {
  if (degree === 0) return 'You';
  if (degree === 1) return 'Direct';
  if (degree === 2) return 'In reach';
  return 'Outer';
}

/** Undirected adjacency for the prototype graph. */
export function getNeighbors(personId: string): Person[] {
  if (personId === 'me') {
    // Members start with the Founder. The Founder account sees their own contacts.
    return activeCircle().map(enrichPerson);
  }

  const person = getPerson(personId);
  if (!person) return [];

  const neighbors: Person[] = [];
  const seen = new Set<string>();

  const add = (p: Person | undefined) => {
    if (!p || p.id === personId || seen.has(p.id)) return;
    seen.add(p.id);
    neighbors.push(p);
  };

  // Connected to you if they're a direct friend
  if (person.degree === 1) add(ME);

  // Real mode: only use live via edges — no dummy PEOPLE / KNOWN_SECOND graph.
  if (circleMode !== 'demo') {
    livePeopleFlat()
      .filter(
        (p) =>
          p.viaId === personId || (p.bridges || []).some((b) => b.id === personId)
      )
      .forEach(add);
    if (person.viaId) add(getPerson(person.viaId));
    return neighbors.map(enrichPerson);
  }

  // Hard-add full 2nd-degree nodes through Known soft-adds (demo only)
  KNOWN_SECOND.filter((p) => p.viaId === personId).forEach(add);

  // People who list this person as the mutual / via (demo only)
  PEOPLE.filter((p) => p.viaId === personId).forEach(add);

  // If this person is 2nd degree, their via is a neighbor
  if (person.viaId) add(getPerson(person.viaId));

  // Other direct friends of yours who "share" the same circle (light prototype links)
  if (person.degree === 1) {
    // Pair a few direct friends as knowing each other for richer ego graphs
    const peerLinks: Record<string, string[]> = {
      misha: ['alex', 'sarah', 'nina'],
      james: ['daniel', 'rahul', 'omar'],
      alex: ['misha', 'michael'],
      michael: ['alex', 'nina'],
      daniel: ['james', 'omar'],
      sarah: ['misha', 'emily'],
      emily: ['sarah', 'tara'],
      rahul: ['james'],
      nina: ['misha', 'michael'],
      omar: ['james', 'daniel'],
      tara: ['emily'],
    };
    (peerLinks[personId] || []).forEach((id) => add(getPerson(id)));
  }

  return neighbors;
}

/**
 * Mutuals between you and a peer (for connect-success, etc.).
 * `total` includes confidential / hidden people; `visible` are safe to name.
 */
export function getMutualsWithPeer(peerKey: string): {
  total: number;
  visible: Person[];
  hiddenCount: number;
} {
  const key = String(peerKey || '').trim();
  const peer = getPerson(key);

  if (peer) {
    const mine = new Set(
      getNeighbors('me')
        .map((p) => p.id)
        .filter((id) => id !== peer.id)
    );
    const shared = getNeighbors(peer.id).filter(
      (p) => p.id !== 'me' && p.id !== peer.id && mine.has(p.id)
    );
    const visible = shared.filter((p) => !p.confidential);
    const hiddenCount = shared.length - visible.length;
    return { total: shared.length, visible, hiddenCount };
  }

  return { total: 0, visible: [], hiddenCount: 0 };
}

/** Ego network around a focus person. */
export function getEgoNetwork(
  focusId: string,
  maxDegree: Degree
): { first: Person[]; second: Person[] } {
  const first = getNeighbors(focusId);
  if (maxDegree < 2) return { first, second: [] };

  const firstIds = new Set(first.map((p) => p.id));
  firstIds.add(focusId);

  const secondMap = new Map<string, Person>();
  first.forEach((friend) => {
    getNeighbors(friend.id).forEach((p) => {
      if (firstIds.has(p.id) || p.id === focusId) return;
      // Only include people who share a path through this focus circle
      secondMap.set(p.id, p);
    });
  });

  return { first, second: Array.from(secondMap.values()) };
}
