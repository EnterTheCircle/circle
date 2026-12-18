import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppNotification,
  ContactChannel,
  IntroRequest,
  INITIAL_INTROS,
  INITIAL_NOTIFICATIONS,
  ME,
  Person,
  SavedCategory,
  defaultAvatar,
  hasRealPhoto,
  getLiveNetwork,
  getPerson,
  initialsFromName,
  isActionableReceivedIntro,
  isBridgeContactNotice,
  isMockPersonId,
  noteOpenForNotification,
  polishNotification,
  personBridges,
  setCircleMode,
  setKnownNetwork,
  setLiveNetwork,
} from '@/constants/mockData';
import type { ConnectionMethod, ConnectionRecord, InviteRewardState } from '@/lib/circleLayers';
import { inviteeIsActive, isKnownLayer } from '@/lib/circleLayers';
import { recordIntent, vagueRetentionCopy } from '@/lib/intentSignals';
import { getApiToken, getSession, signOut as authSignOut } from '@/lib/circleAuth';
import { api, apiEnabled, type NoteThreadDto } from '@/lib/api';
import { claimLiveWord, getIdentityId, normalizeWord } from '@/lib/identityCode';
import { hapticSuccess, hapticWarning } from '@/lib/feedback';
import { heldLayerFor, MAX_KNOWN, phoneKey10, type HeldLayer } from '@/lib/heldPeople';
import { isShareablePhoto, toShareablePhoto } from '@/lib/avatars';
import { validateIntroNote } from '@/lib/introNote';
import { normalizeDobIso } from '@/lib/dob';
import {
  notifyInboxItem,
  primeNotificationHandler,
  requestInboxPermission,
} from '@/lib/introNotifications';
import {
  allowsIntroRequests,
  allowsMakingIntros,
  canRequestIntroTo,
  hasActiveMessageLink,
  hasPendingIntroTo,
  introOptOutMessage,
  pendingIntroAsk,
  pendingIntroAskMessage,
} from '@/lib/introGate';

const KNOWN_DRIP_BATCH = 6;
const KNOWN_DRIP_MS = 220;
const KNOWN_SAVE_CONCURRENCY = 4;
const ONBOARDING_KEY = 'mycircle.onboarding.v1';
const PROFILE_KEY = 'mycircle.profile.v1';
const PRIVACY_KEY = 'mycircle.privacy.v1';
const NOTIFICATION_SETTINGS_KEY = 'mycircle.notificationSettings.v1';

const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  newConnections: true,
  intros: true,
  notes: true,
};

function normalizeNotificationSettings(raw: unknown): NotificationSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    newConnections: src.newConnections !== false,
    intros: src.intros !== false,
    notes: src.notes !== false,
  };
}

const ASKS_KEY = 'circle.connect.asks.v1';
const INTROS_KEY = 'circle.intros.v1';
const KNOWN_KEY = 'circle.known.v1';
const REMOVED_KNOWN_KEY = 'circle.known.removed.v1';
const RECORDS_KEY = 'circle.connections.v1';
const CIRCLE_CACHE_KEY = 'circle.networkFirst.v1';
const FIRST_MUTUAL_KEY = 'circle.firstMutual.v1';
const INVITES_KEY = 'circle.invites.v1';
/** Survive an account reset: auth (managed by circleAuth), analytics ids, a pre-signup invite, onboarding. */
const DEVICE_SCOPED_KEYS = new Set([
  ONBOARDING_KEY,
  'circle.auth.session.v1',
  'circle.auth.token.v1',
  'circle.analytics.vid.v1',
  'circle.analytics.sessionVisit.v1',
  'circle.pendingJoin.v1',
]);

function blankProfile(): ProfileState {
  return {
    name: ME.name,
    location: ME.location,
    profession: ME.profession,
    company: '',
    linkedinHandle: '',
    pronouns: '',
    interests: ME.interests,
    languages: [],
    photo: defaultAvatar('circle-member'),
    first10k: true,
    openTo: 'Catch-up, Work, Job-referral',
    dateOfBirth: '',
    orbitInitials: '',
  };
}

function snapshotCirclePerson(id: string, name?: string, extra?: Partial<Person>): Person {
  const display = (name || extra?.name || 'Member').trim() || 'Member';
  return {
    ...extra,
    id,
    name: display,
    firstName: extra?.firstName || display.split(/\s+/)[0] || 'Member',
    profession: extra?.profession || '',
    location: extra?.location || '',
    interests: extra?.interests || [],
    bio: extra?.bio || '',
    color: extra?.color || '#C4A574',
    initials: extra?.initials || initialsFromName(display),
    photo: extra?.photo || '',
    degree: 1,
    layer: 'circle',
  };
}

export type ConnectAsk = {
  id: string;
  fromName: string;
  fromWord: string;
  toWord: string;
  kind: 'word' | 'link';
  status: 'pending' | 'connected';
  createdAt: number;
};

export type ContactsPermissionState = 'undetermined' | 'granted' | 'denied';

export type AccountState = {
  phone: string;
  contactsPermission: ContactsPermissionState;
  contactChannel: ContactChannel;
  contactHandle: string;
};

export type SavedPerson = {
  personId: string;
  category: SavedCategory;
  note?: string;
};

export type NotificationSettings = {
  newConnections: boolean;
  intros: boolean;
  notes: boolean;
};

export type PrivacySettings = {
  showProfession: boolean;
  showLocation: boolean;
  showInterests: boolean;
  allowFoFDiscovery: boolean;
  allowIntroRequests: boolean;
  /** People can ask you to introduce them to someone. */
  allowMakeIntros: boolean;
  shareProfessionalConnections: boolean;
  /** Appear as “Confidential” to friends-of-friends */
  ghostToSecond: boolean;
  /** Allow Circle notes (kickstarter writes) */
  allowWrites: boolean;
  /** Stranger Pulse via a shareable link. Off until the person turns it on. */
  allowPulseLink: boolean;
};

const DEFAULT_PRIVACY: PrivacySettings = {
  showProfession: true,
  showLocation: true,
  showInterests: true,
  allowFoFDiscovery: true,
  allowIntroRequests: true,
  allowMakeIntros: true,
  shareProfessionalConnections: false,
  ghostToSecond: false,
  allowWrites: true,
  allowPulseLink: false,
};

function normalizePrivacy(raw: unknown): PrivacySettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const allowIntroRequests = src.allowIntroRequests !== false;
  return {
    showProfession: src.showProfession !== false,
    showLocation: src.showLocation !== false,
    showInterests: src.showInterests !== false,
    allowFoFDiscovery: src.allowFoFDiscovery !== false,
    allowIntroRequests,
    allowMakeIntros:
      src.allowMakeIntros === false
        ? false
        : src.allowMakeIntros == null && !allowIntroRequests
          ? false
          : src.allowMakeIntros !== false,
    shareProfessionalConnections: !!src.shareProfessionalConnections,
    ghostToSecond: !!src.ghostToSecond,
    allowWrites: src.allowWrites !== false,
    allowPulseLink: src.allowPulseLink === true,
  };
}

type ProfileState = {
  name: string;
  location: string;
  /** Optional — leave blank if they don’t want to share. */
  profession: string;
  /** Optional workplace — helps company / industry intros. */
  company: string;
  /** LinkedIn vanity username (part after linkedin.com/in/). */
  linkedinHandle: string;
  /** Optional pronouns — free text, she/her. */
  pronouns: string;
  interests: string[];
  /** Spoken languages — collected in post-enter setup. */
  languages: string[];
  /** Profile photo URI (generated default or user-picked). */
  photo: string;
  /** Early member badge */
  first10k: boolean;
  /** What they’re open to on Circle notes */
  openTo: string;
  /** YYYY-MM-DD — account only, never shown to others */
  dateOfBirth: string;
  /** 2–3 letters on orbit when first name is long */
  orbitInitials: string;
};

type AppContextValue = {
  onboardingReady: boolean;
  hasSignedUp: boolean;
  hasCompletedHowTo: boolean;
  /** Post how-to: photo / phone / hometown / languages / interests (and LinkedIn soft-import). */
  hasCompletedProfileSetup: boolean;
  /** First-run Known vs Circle explainer (+ optional add-five). */
  hasSeenLayersIntro: boolean;
  account: AccountState;
  completeSignup: (account: AccountState) => Promise<void>;
  completeHowTo: (accountOverride?: AccountState) => Promise<void>;
  completeProfileSetup: (accountOverride?: AccountState) => Promise<void>;
  completeLayersIntro: () => Promise<void>;
  /** Web marketing path: signup + skip how-to in one step */
  enterFromLanding: (account: AccountState) => Promise<void>;
  /** Returning sign-in — skip make-this-you and layers explainer. */
  enterReturningUser: (account: AccountState) => Promise<void>;
  /** Clear session / onboarding (web sign out) */
  signOut: () => Promise<void>;
  /** Permanently delete the signed-in account (App Store requirement). */
  deleteAccount: () => Promise<boolean>;
  resetLocalAccount: () => Promise<void>;
  /** Public sample circle and tour, before an account exists. */
  demoMode: boolean;
  enterDemo: () => Promise<void>;
  /** Signed in as the app founder, not a new member named Founder. */
  isAppFounder: boolean;
  recognizeFounder: () => void;
  /** Show the earned-medal animation once after signup. */
  badgeCelebrate: boolean;
  dismissBadge: () => void;
  updateAccount: (patch: Partial<AccountState>) => void;
  profile: ProfileState;
  updateProfile: (
    patch: Partial<ProfileState> & { contactChannel?: string; contactHandle?: string }
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  saved: SavedPerson[];
  rememberPerson: (personId: string, category?: SavedCategory) => void;
  removeSaved: (personId: string) => void;
  moveSaved: (personId: string, category: SavedCategory) => void;
  isSaved: (personId: string) => boolean;
  intros: IntroRequest[];
  pendingIntroCount: number;
  /** Unread updates + intros that need Approve/Share (bell badge). */
  attentionCount: number;
  respondIntro: (
    id: string,
    action: 'accept' | 'decline',
    opts?: { note?: string }
  ) => Promise<boolean>;
  refreshNotifications: () => Promise<void>;
  /** 2nd-degree: ask a specific mutual (or primary via) to intro you to this person */
  requestIntro: (
    personId: string,
    reason?: string,
    bridge?: { id?: string; name?: string }
  ) => boolean;
  /** 1st: ask them to intro you to someone in their circle */
  askHerToIntroduce: (bridge: Person, target: Person, note?: string) => Promise<void>;
  /** 1st: offer help with optional short note */
  offerHelp: (person: Person, note: string) => Promise<void>;
  /** 1st: introduce them to someone in your circle (no why) */
  introduceHerTo: (person: Person, fromMyCircle: Person) => Promise<void>;
  /** Drop a Direct from Circle (both sides). */
  removeFromCircle: (personId: string) => Promise<boolean>;
  /** Drop a soft Known person from your orbit. */
  removeFromKnown: (personId: string) => Promise<boolean>;
  refreshIntros: () => Promise<void>;
  notes: NoteThreadDto[];
  pendingNoteCount: number;
  refreshNotes: () => Promise<void>;
  fetchPersonCircle: (personId: string) => Promise<Person[]>;
  notifications: AppNotification[];
  markNotificationsRead: () => void | Promise<void>;
  clearNotifications: () => Promise<void>;
  clearNotification: (id: string) => Promise<void>;
  unreadCount: number;
  notificationSettings: NotificationSettings;
  toggleNotificationSetting: (key: keyof NotificationSettings) => void;
  notificationSaving: boolean;
  notificationError: string | null;
  privacy: PrivacySettings;
  togglePrivacy: (key: keyof PrivacySettings) => void;
  /** True while a privacy change is syncing to the server */
  privacySaving: boolean;
  privacyError: string | null;
  recentConnections: string[];
  addConnection: (
    personId: string,
    opts?: { method?: ConnectionMethod; howWeMet?: string; name?: string }
  ) => void;
  knownPeople: Person[];
  softAddKnown: (person: Person) => void;
  /** Soft-add a confirmed contact list into Known. */
  confirmAddKnownPeople: (people: Person[]) => Promise<number>;
  makeItReal: (personId: string) => void;
  isKnown: (personId: string) => boolean;
  /** Circle or Known already holds this person (id or phone). */
  heldAs: (personId?: string, phones?: string[]) => HeldLayer | null;
  connectionRecords: ConnectionRecord[];
  markReachedOut: (personId: string) => void;
  confirmCatchUp: (personId: string) => void;
  inviteRewards: InviteRewardState[];
  registerInvite: (inviteeId: string, inviteeName: string) => void;
  maybeUnlockInviteReward: (inviteeId: string) => void;
  connectAsks: ConnectAsk[];
  sendConnectAsk: (
    toWord: string,
    kind?: 'word' | 'link'
  ) => Promise<{ ok: true; fromWord: string } | { ok: false; error: string }>;
  confirmConnectAsk: (id: string, senderWord: string) => boolean;
  tourMode: 'off' | 'welcome' | 'tour';
  tourStep: number;
  /** True after the first mutual Circle connection has landed. */
  firstMutualLanded: boolean;
  startTour: () => void;
  dismissTour: () => void;
  setTourStep: (step: number) => void;
  toast: {
    message: string;
    tone: 'default' | 'warm' | 'error';
    key: number;
    leaving?: boolean;
  } | null;
  showToast: (
    message: string,
    opts?: { tone?: 'default' | 'warm' | 'error'; durationMs?: number }
  ) => void;
  clearToast: () => void;
  /** Live 1st + 2nd circle from Render (empty in demo). */
  networkFirst: Person[];
  networkSecond: Person[];
  refreshNetwork: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

const DEFAULT_ACCOUNT: AccountState = {
  phone: '',
  contactsPermission: 'undetermined',
  contactChannel: 'mycircle',
  contactHandle: '',
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [onboardingReady, setOnboardingReady] = useState(false);
  const [hasSignedUp, setHasSignedUp] = useState(false);
  const [hasCompletedHowTo, setHasCompletedHowTo] = useState(false);
  const [hasCompletedProfileSetup, setHasCompletedProfileSetup] = useState(false);
  const [hasSeenLayersIntro, setHasSeenLayersIntro] = useState(false);
  const [account, setAccount] = useState<AccountState>(DEFAULT_ACCOUNT);
  const [profile, setProfile] = useState<ProfileState>(blankProfile);
  const [saved, setSaved] = useState<SavedPerson[]>([]);
  const [intros, setIntros] = useState<IntroRequest[]>(INITIAL_INTROS);
  const [notes, setNotes] = useState<NoteThreadDto[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [notificationSaving, setNotificationSaving] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState<PrivacySettings>(DEFAULT_PRIVACY);
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [recentConnections, setRecentConnections] = useState<string[]>([]);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'default' | 'warm' | 'error';
    key: number;
    leaving?: boolean;
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastExitRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastKeyRef = useRef(0);
  const [connectAsks, setConnectAsks] = useState<ConnectAsk[]>([]);
  const [tourMode, setTourMode] = useState<'off' | 'welcome' | 'tour'>('off');
  const [tourStep, setTourStepState] = useState(0);
  const [demoMode, setDemoMode] = useState(false);
  const [isAppFounder, setIsAppFounder] = useState(false);
  const [badgeCelebrate, setBadgeCelebrate] = useState(false);
  const [networkFirst, setNetworkFirst] = useState<Person[]>([]);
  const [firstMutualLanded, setFirstMutualLanded] = useState(false);
  const [networkSecond, setNetworkSecond] = useState<Person[]>([]);
  const [knownPeople, setKnownPeople] = useState<Person[]>([]);
  const knownPeopleRef = useRef<Person[]>([]);
  knownPeopleRef.current = knownPeople;
  const networkFirstRef = useRef<Person[]>([]);
  networkFirstRef.current = networkFirst;
  const knownSaveInFlightRef = useRef(0);
  const removedKnownRef = useRef<{ ids: Set<string>; phones: Set<string> }>({
    ids: new Set(),
    phones: new Set(),
  });
  const [connectionRecords, setConnectionRecords] = useState<ConnectionRecord[]>([]);
  const [inviteRewards, setInviteRewards] = useState<InviteRewardState[]>([]);
  const connectionRecordsRef = useRef(connectionRecords);
  connectionRecordsRef.current = connectionRecords;
  const networkSecondRef = useRef(networkSecond);
  networkSecondRef.current = networkSecond;
  /** Recently added Circle peers — keep optimistic until server catches up (~20s). */
  const pendingCircleUntilRef = useRef<Map<string, number>>(new Map());
  const notificationSettingsRef = useRef(notificationSettings);
  notificationSettingsRef.current = notificationSettings;
  const introsRef = useRef(intros);
  introsRef.current = intros;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const clearedNotifIdsRef = useRef<Set<string>>(new Set());

  const persistRemovedKnown = useCallback(() => {
    const payload = {
      ids: Array.from(removedKnownRef.current.ids),
      phones: Array.from(removedKnownRef.current.phones),
    };
    void AsyncStorage.setItem(REMOVED_KNOWN_KEY, JSON.stringify(payload));
  }, []);

  const markKnownRemoved = useCallback(
    (person: { id: string; pendingPhone?: string }) => {
      removedKnownRef.current.ids.add(person.id);
      const key = phoneKey10(person.pendingPhone);
      if (key) removedKnownRef.current.phones.add(key);
      persistRemovedKnown();
    },
    [persistRemovedKnown]
  );

  const clearKnownRemoved = useCallback(
    (person: { id: string; pendingPhone?: string }) => {
      removedKnownRef.current.ids.delete(person.id);
      const key = phoneKey10(person.pendingPhone);
      if (key) removedKnownRef.current.phones.delete(key);
      persistRemovedKnown();
    },
    [persistRemovedKnown]
  );

  const persistKnown = useCallback((people: Person[]) => {
    const removed = removedKnownRef.current;
    const next = people.filter((p) => {
      if (removed.ids.has(p.id)) return false;
      const key = phoneKey10(p.pendingPhone);
      return !key || !removed.phones.has(key);
    });
    knownPeopleRef.current = next;
    setKnownPeople(next);
    setKnownNetwork(next);
    void AsyncStorage.setItem(KNOWN_KEY, JSON.stringify(next));
  }, []);

  const persistRecords = useCallback((recs: ConnectionRecord[]) => {
    connectionRecordsRef.current = recs;
    setConnectionRecords(recs);
    void AsyncStorage.setItem(RECORDS_KEY, JSON.stringify(recs));
  }, []);

  const refreshNetwork = useCallback(async () => {
    if (!apiEnabled || demoMode) {
      // Avoid setState-no-op storms (empty arrays every call → max-update-depth).
      setNetworkFirst((prev) => (prev.length ? [] : prev));
      setNetworkSecond((prev) => (prev.length ? [] : prev));
      setLiveNetwork({ first: [], second: [] });
      return;
    }
    const token = await getApiToken();
    if (!token) return;
    const res = await api.network(token);
    if (!res.ok) return;
    const usablePhoto = (p: Person): Person => ({
      ...p,
      photo: isShareablePhoto(p.photo) ? p.photo : '',
    });
    const first = ((res.first || []) as Person[])
      .filter((p) => !isMockPersonId(p.id))
      .map(usablePhoto);
    const second = ((res.second || []) as Person[])
      .filter((p) => !isMockPersonId(p.id))
      .map(usablePhoto);
    const byId = new Map(first.map((p) => [p.id, { ...p, degree: 1 as const, layer: 'circle' as const }]));
    const now = Date.now();
    // Only keep optimistic Circle adds for a short window — never resurrect removed peers.
    setNetworkFirst((prev) => {
      for (const [id, until] of [...pendingCircleUntilRef.current.entries()]) {
        if (until <= now || byId.has(id)) pendingCircleUntilRef.current.delete(id);
      }
      for (const p of prev) {
        const until = pendingCircleUntilRef.current.get(p.id);
        if (
          until &&
          until > now &&
          !byId.has(p.id) &&
          !isMockPersonId(p.id)
        ) {
          byId.set(p.id, { ...p, degree: 1, layer: 'circle' });
        }
      }
      const merged = Array.from(byId.values());
      setLiveNetwork({ first: merged, second });
      void AsyncStorage.setItem(CIRCLE_CACHE_KEY, JSON.stringify(merged));
      return merged;
    });
    setNetworkSecond(second);
    // Prune local Circle records the server no longer lists (other side removed you).
    const serverCircleIds = new Set(first.map((p) => p.id));
    for (const [id, until] of pendingCircleUntilRef.current.entries()) {
      if (until > now) serverCircleIds.add(id);
    }
    const prunedRecs = connectionRecordsRef.current.filter(
      (r) => r.layer !== 'circle' || serverCircleIds.has(r.personId)
    );
    if (prunedRecs.length !== connectionRecordsRef.current.length) {
      connectionRecordsRef.current = prunedRecs;
      persistRecords(prunedRecs);
    }
    // Server Known (soft) — merge; drop anyone who is already Circle (first).
    const circleIds = new Set(serverCircleIds);
    const serverKnown = ((res.known || []) as Person[])
      .filter((p) => !isMockPersonId(p.id) && !circleIds.has(p.id))
      .map((p) => ({
        ...p,
        degree: 1 as const,
        layer: 'known' as const,
        contactChannel: undefined,
        contactHandle: '',
      }));
    setKnownPeople((prev) => {
      const removed = removedKnownRef.current;
      const byId = new Map(
        prev
          .filter((p) => !circleIds.has(p.id) && !removed.ids.has(p.id))
          .filter((p) => {
            const key = phoneKey10(p.pendingPhone);
            return !key || !removed.phones.has(key);
          })
          .map((p) => [p.id, p] as const)
      );
      const serverKnownIds = new Set(serverKnown.map((p) => p.id));
      for (const p of serverKnown) {
        if (removed.ids.has(p.id)) continue;
        const key = phoneKey10(p.pendingPhone);
        if (key && removed.phones.has(key)) continue;
        byId.set(p.id, { ...byId.get(p.id), ...p });
      }
      // Drop local contact: stubs once that phone joined (now in server Known).
      // Also drop local-only soft-adds the server no longer lists (deleted accounts).
      void (async () => {
        if (!apiEnabled || demoMode) return;
        const token = await getApiToken();
        if (!token) return;
        if (knownSaveInFlightRef.current > 0) return;
        const pend = await api.knownPending(token);
        if (!pend.ok || !pend.pending) return;
        if (knownSaveInFlightRef.current > 0) return;
        const still = new Set(pend.pending.map((x) => x.phoneKey));
        setKnownPeople((cur) => {
          const pruned = cur.filter((p) => {
            if (removedKnownRef.current.ids.has(p.id)) return false;
            const key = phoneKey10(p.pendingPhone);
            if (key && removedKnownRef.current.phones.has(key)) return false;
            if (p.id.startsWith('contact:') || p.id.startsWith('invite:')) {
              if (!p.pendingPhone) return true;
              return still.has(key);
            }
            // Server-backed Known must still exist on /network.
            return serverKnownIds.has(p.id);
          });
          if (pruned.length === cur.length) return cur;
          setKnownNetwork(pruned);
          void AsyncStorage.setItem(KNOWN_KEY, JSON.stringify(pruned));
          return pruned;
        });
      })();
      const next = Array.from(byId.values())
        .filter((p) => {
          if (p.id.startsWith('contact:') || p.id.startsWith('invite:')) return true;
          return serverKnownIds.has(p.id);
        })
        .map((p) => ({
          ...p,
          contactChannel: undefined,
          contactHandle: '',
        }));
      setKnownNetwork(next);
      void AsyncStorage.setItem(KNOWN_KEY, JSON.stringify(next));
      return next;
    });
  }, [demoMode, persistRecords]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(ONBOARDING_KEY);
        if (cancelled) return;
        if (raw) {
          const parsed = JSON.parse(raw) as {
            hasSignedUp?: boolean;
            hasCompletedHowTo?: boolean;
            hasCompletedProfileSetup?: boolean;
            hasSeenLayersIntro?: boolean;
            demo?: boolean;
            account?: Partial<AccountState>;
          };
          setHasSignedUp(!!parsed.hasSignedUp);
          setHasCompletedHowTo(!!parsed.hasCompletedHowTo);
          // Grandfather members who already finished how-to before this screen shipped.
          setHasCompletedProfileSetup(
            parsed.hasCompletedProfileSetup !== undefined
              ? !!parsed.hasCompletedProfileSetup
              : !!parsed.hasCompletedHowTo
          );
          // Existing members skip the new layers intro.
          setHasSeenLayersIntro(
            parsed.hasSeenLayersIntro !== undefined
              ? !!parsed.hasSeenLayersIntro
              : !!parsed.hasCompletedProfileSetup || !!parsed.hasCompletedHowTo
          );
          // Demo mode retired — force real member session going forward.
          if (parsed.demo) {
            parsed.demo = false;
            void AsyncStorage.setItem(
              ONBOARDING_KEY,
              JSON.stringify({ ...parsed, demo: false })
            );
          }
          setDemoMode(false);
          setCircleMode('member');
          if (parsed.account) {
            setAccount({ ...DEFAULT_ACCOUNT, ...parsed.account });
          }
        }
        const asksRaw = await AsyncStorage.getItem(ASKS_KEY);
        if (!cancelled && asksRaw) {
          setConnectAsks(JSON.parse(asksRaw) as ConnectAsk[]);
        }
        const removedRaw = await AsyncStorage.getItem(REMOVED_KNOWN_KEY);
        if (!cancelled && removedRaw) {
          try {
            const parsed = JSON.parse(removedRaw) as { ids?: string[]; phones?: string[] };
            removedKnownRef.current = {
              ids: new Set(parsed.ids || []),
              phones: new Set((parsed.phones || []).map(phoneKey10).filter(Boolean)),
            };
          } catch {
            /* ignore */
          }
        }
        const knownRaw = await AsyncStorage.getItem(KNOWN_KEY);
        if (!cancelled) {
          const people = (knownRaw ? (JSON.parse(knownRaw) as Person[]) : []).filter(
            (p) => !isMockPersonId(p.id)
          );
          persistKnown(people);
        }
        const recRaw = await AsyncStorage.getItem(RECORDS_KEY);
        if (!cancelled && recRaw) {
          const recs = (JSON.parse(recRaw) as ConnectionRecord[]).filter(
            (r) => !isMockPersonId(r.personId)
          );
          setConnectionRecords(recs);
        }
        const circleRaw = await AsyncStorage.getItem(CIRCLE_CACHE_KEY);
        if (!cancelled && circleRaw) {
          try {
            const cached = (JSON.parse(circleRaw) as Person[]).filter((p) => !isMockPersonId(p.id));
            if (cached.length) {
              setNetworkFirst(cached.map((p) => ({ ...p, degree: 1 as const, layer: 'circle' as const })));
              setLiveNetwork({ first: cached, second: getLiveNetwork().second });
            }
          } catch {
            /* ignore */
          }
        }
        const mutualRaw = await AsyncStorage.getItem(FIRST_MUTUAL_KEY);
        if (!cancelled && mutualRaw === 'done') setFirstMutualLanded(true);
        const introsRaw = await AsyncStorage.getItem(INTROS_KEY);
        if (!cancelled && introsRaw) {
          try {
            const cached = JSON.parse(introsRaw) as IntroRequest[];
            if (Array.isArray(cached) && cached.length) setIntros(cached);
          } catch {
            /* ignore bad cache */
          }
        }
        const invRaw = await AsyncStorage.getItem(INVITES_KEY);
        if (!cancelled && invRaw) {
          setInviteRewards(JSON.parse(invRaw) as InviteRewardState[]);
        }
        // Vague retention (first-party intent) — soft inbox nudge
        if (!cancelled) {
          const vague = await vagueRetentionCopy();
          if (vague) {
            setNotifications((prev) => {
              if (prev.some((n) => n.id.startsWith('vague-'))) return prev;
              return [
                {
                  id: `vague-${Date.now()}`,
                  title: vague.title,
                  body: vague.body,
                  time: 'Just now',
                  unread: true,
                },
                ...prev,
              ];
            });
          }
        }
        const celebrate = await AsyncStorage.getItem('circle.badge.celebrate');
        const guide = await AsyncStorage.getItem('circle.guide.v2');
        const onboarding = raw ? (JSON.parse(raw) as { demo?: boolean; hasSignedUp?: boolean }) : null;
        if (!cancelled && celebrate !== 'seen' && onboarding?.hasSignedUp && !onboarding.demo) {
          setBadgeCelebrate(true);
        }
        // No auto multi-slide tour — empty-state coaching (Add five) handles first run.
        if (!cancelled && !guide && onboarding?.hasSignedUp && !onboarding.demo) {
          void AsyncStorage.setItem('circle.guide.v2', 'coach');
        }
        const profileRaw = await AsyncStorage.getItem(PROFILE_KEY);
        const session = await getSession();
        const founderSession =
          session?.username?.toLowerCase() === 'founder' ||
          session?.username?.toLowerCase() === 'suryakanna' ||
          session?.username?.toLowerCase() === 'suryakhanna';
        if (founderSession && !onboarding?.demo) {
          // Founder signs in as a normal member for Circle UX; stats stay founder-gated server-side.
          setIsAppFounder(false);
          setCircleMode('member');
        }
        if (!cancelled) {
          setNotifications(INITIAL_NOTIFICATIONS);
        }
        if (cancelled) return;
        if (profileRaw) {
          const parsed = JSON.parse(profileRaw) as Partial<ProfileState>;
          let name = parsed.name?.trim() || session?.name?.trim() || ME.name;
          if (founderSession && /founder/i.test(name)) name = session?.name?.trim() || 'You';
          const next: ProfileState = {
            name,
            location: parsed.location || '',
            profession: parsed.profession || '',
            company: parsed.company || '',
            linkedinHandle: parsed.linkedinHandle || '',
            pronouns: parsed.pronouns || '',
            interests: Array.isArray(parsed.interests) ? parsed.interests : [],
            languages: Array.isArray(parsed.languages) ? parsed.languages : [],
            photo: hasRealPhoto(parsed.photo) ? parsed.photo! : defaultAvatar(),
            first10k: false,
            openTo: parsed.openTo || 'Catch-up, Work, Job-referral',
            dateOfBirth: normalizeDobIso(parsed.dateOfBirth) || '',
            orbitInitials: parsed.orbitInitials || '',
          };
          setProfile(next);
          const photoScrubbed = !hasRealPhoto(parsed.photo) && !!parsed.photo;
          if (photoScrubbed) {
            await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
          }
        } else if (session?.name) {
          const name = session.name.trim();
          const next: ProfileState = {
            name,
            location: '',
            profession: '',
            company: '',
            linkedinHandle: '',
            pronouns: '',
            interests: [],
            languages: [],
            photo: defaultAvatar(),
            first10k: false,
            openTo: 'Catch-up, Work, Job-referral',
            dateOfBirth: '',
            orbitInitials: '',
          };
          setProfile(next);
          await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
        }

        const privacyRaw = await AsyncStorage.getItem(PRIVACY_KEY);
        if (privacyRaw && !cancelled) {
          try {
            setPrivacy(normalizePrivacy(JSON.parse(privacyRaw)));
          } catch {
            /* keep defaults */
          }
        }

        const notifRaw = await AsyncStorage.getItem(NOTIFICATION_SETTINGS_KEY);
        if (notifRaw && !cancelled) {
          try {
            setNotificationSettings(normalizeNotificationSettings(JSON.parse(notifRaw)));
          } catch {
            /* keep defaults */
          }
        }

        // Hydrate profile + privacy from live API when signed in.
        if (apiEnabled && !onboarding?.demo) {
          try {
            const token = await getApiToken();
            if (token) {
              // Open on the cached profile if the server is slow; never hold startup on it.
              const me = await Promise.race([
                api.me(token),
                new Promise<{ ok: false; error: string }>((resolve) =>
                  setTimeout(() => resolve({ ok: false, error: 'slow' }), 6000)
                ),
              ]);
              if (me.ok && me.profile && !cancelled) {
                const pr = me.profile as Record<string, unknown>;
                const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
                const list = (v: unknown) =>
                  Array.isArray(v) && v.length ? (v as string[]) : undefined;
                setProfile((prev) => {
                  const serverPhoto = str(pr.photo);
                  const next: ProfileState = {
                    ...prev,
                    name: str(pr.name) || prev.name,
                    location: str(pr.location) ?? prev.location,
                    profession: str(pr.profession) ?? prev.profession,
                    company: str(pr.company) ?? prev.company,
                    pronouns: str(pr.pronouns) ?? prev.pronouns,
                    interests: list(pr.interests) || prev.interests,
                    photo: isShareablePhoto(serverPhoto)
                      ? serverPhoto!
                      : hasRealPhoto(prev.photo)
                        ? prev.photo
                        : defaultAvatar(),
                    linkedinHandle:
                      str(pr.linkedin_handle) || str(pr.linkedinHandle) || prev.linkedinHandle,
                    openTo: str(pr.open_to) || str(pr.openTo) || prev.openTo,
                    dateOfBirth:
                      normalizeDobIso(str(pr.date_of_birth) || str(pr.dateOfBirth) || '') ||
                      prev.dateOfBirth ||
                      '',
                  };
                  // Local has a picture the server can't share — convert and push.
                  if (!isShareablePhoto(serverPhoto) && hasRealPhoto(prev.photo)) {
                    void (async () => {
                      const share = await toShareablePhoto(prev.photo);
                      if (share) await api.updateProfile(token, { photo: share });
                    })().catch(() => {});
                  }
                  void AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
                  return next;
                });
                if (pr.privacy) {
                  const nextPriv = normalizePrivacy(pr.privacy);
                  setPrivacy(nextPriv);
                  void AsyncStorage.setItem(PRIVACY_KEY, JSON.stringify(nextPriv));
                }
                if (pr.notification_prefs || pr.notificationPrefs) {
                  const nextNotif = normalizeNotificationSettings(
                    pr.notification_prefs || pr.notificationPrefs
                  );
                  setNotificationSettings(nextNotif);
                  void AsyncStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(nextNotif));
                }
              }
            }
          } catch {
            /* hydrate is best-effort */
          }
        }

        // A cached profile is not a session. Without the API token, Save cannot persist.
        if (apiEnabled && !cancelled) {
          const token = await getApiToken();
          if (!token) {
            setHasSignedUp(false);
            if (raw) {
              try {
                const parsed = JSON.parse(raw) as Record<string, unknown>;
                await AsyncStorage.setItem(
                  ONBOARDING_KEY,
                  JSON.stringify({ ...parsed, hasSignedUp: false, demo: false })
                );
              } catch {
                /* keep going so sign-in can recover the session */
              }
            }
          }
        }
      } catch {
        /* ignore corrupt storage */
      } finally {
        if (!cancelled) setOnboardingReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistOnboarding = useCallback(
    async (next: {
      hasSignedUp: boolean;
      hasCompletedHowTo: boolean;
      hasCompletedProfileSetup?: boolean;
      hasSeenLayersIntro?: boolean;
      account: AccountState;
      demo?: boolean;
    }) => {
      await AsyncStorage.setItem(ONBOARDING_KEY, JSON.stringify(next));
    },
    []
  );

  const showToast = useCallback(
    (message: string, opts?: { tone?: 'default' | 'warm' | 'error'; durationMs?: number }) => {
      const text = String(message || '').trim();
      if (!text) return;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (toastExitRef.current) clearTimeout(toastExitRef.current);
      const tone = opts?.tone || 'default';
      const key = ++toastKeyRef.current;
      const duration =
        opts?.durationMs ?? (tone === 'warm' ? 3800 : tone === 'error' ? 3400 : 2800);
      setToast({ message: text, tone, key });
      toastTimerRef.current = setTimeout(() => {
        setToast((cur) => (cur?.key === key ? { ...cur, leaving: true } : cur));
        toastExitRef.current = setTimeout(() => {
          setToast((cur) => (cur?.key === key ? null : cur));
        }, 340);
      }, duration);
    },
    []
  );

  const landCircleFromKnown = useCallback(
    (personId: string, name?: string, localId?: string, opts?: { quiet?: boolean }) => {
      if (!personId) return;
      const drop = new Set([personId, localId].filter(Boolean) as string[]);
      persistKnown(knownPeopleRef.current.filter((p) => !drop.has(p.id)));
      pendingCircleUntilRef.current.set(personId, Date.now() + 20_000);
      persistRecords([
        {
          personId,
          layer: 'circle',
          method: 'contacts',
          howWeMet: 'Mutual Known',
          metAt: Date.now(),
          source: 'contacts',
        },
        ...connectionRecordsRef.current.filter(
          (r) => r.personId !== personId && r.personId !== localId
        ),
      ]);
      const snap = snapshotCirclePerson(
        personId,
        name,
        getPerson(personId) || getPerson(localId || '') || undefined
      );
      setNetworkFirst((prev) => {
        const next = [snap, ...prev.filter((p) => p.id !== personId)];
        setLiveNetwork({ first: next, second: getLiveNetwork().second });
        void AsyncStorage.setItem(CIRCLE_CACHE_KEY, JSON.stringify(next));
        return next;
      });
      if (!opts?.quiet) {
        hapticSuccess();
        showToast(name ? `In Circle with ${name.split(' ')[0]}` : 'In Circle');
      }
      void refreshNetwork();
    },
    [persistKnown, persistRecords, refreshNetwork, showToast]
  );

  const clearToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (toastExitRef.current) clearTimeout(toastExitRef.current);
    toastTimerRef.current = null;
    toastExitRef.current = null;
    setToast(null);
  }, []);

  const updateAccount = useCallback(
    (patch: Partial<AccountState>) => {
      setAccount((prev) => {
        const next = { ...prev, ...patch };
        void persistOnboarding({
          hasSignedUp,
          hasCompletedHowTo,
          hasCompletedProfileSetup,
          hasSeenLayersIntro,
          account: next,
        });
        return next;
      });
    },
    [
      persistOnboarding,
      hasSignedUp,
      hasCompletedHowTo,
      hasCompletedProfileSetup,
      hasSeenLayersIntro,
    ]
  );

  const completeSignup = useCallback(
    async (nextAccount: AccountState) => {
      setAccount(nextAccount);
      setHasSignedUp(true);
      setHasCompletedHowTo(true);
      setHasCompletedProfileSetup(false);
      await persistOnboarding({
        hasSignedUp: true,
        hasCompletedHowTo: true,
        hasCompletedProfileSetup: false,
        account: nextAccount,
      });
      showToast('Account ready');
    },
    [persistOnboarding, showToast]
  );

  const completeHowTo = useCallback(
    async (accountOverride?: AccountState) => {
      const nextAccount = accountOverride ?? account;
      if (accountOverride) setAccount(accountOverride);
      setHasCompletedHowTo(true);
      await persistOnboarding({
        hasSignedUp: true,
        hasCompletedHowTo: true,
        hasCompletedProfileSetup: false,
        account: nextAccount,
      });
    },
    [account, persistOnboarding]
  );

  const completeProfileSetup = useCallback(
    async (accountOverride?: AccountState) => {
      const nextAccount = accountOverride ?? account;
      if (accountOverride) setAccount(accountOverride);
      setHasCompletedProfileSetup(true);
      await persistOnboarding({
        hasSignedUp: true,
        hasCompletedHowTo: true,
        hasCompletedProfileSetup: true,
        hasSeenLayersIntro: false,
        account: nextAccount,
      });
    },
    [account, persistOnboarding]
  );

  const completeLayersIntro = useCallback(async () => {
    setHasSeenLayersIntro(true);
    await persistOnboarding({
      hasSignedUp: true,
      hasCompletedHowTo: true,
      hasCompletedProfileSetup: true,
      hasSeenLayersIntro: true,
      account,
    });
    // Walkthrough paused — orbit opens clean after setup.
    setTourMode('off');
  }, [account, persistOnboarding]);

  const enterFromLanding = useCallback(
    async (nextAccount: AccountState) => {
      setAccount(nextAccount);
      setHasSignedUp(true);
      setHasCompletedHowTo(true);
      setHasCompletedProfileSetup(false);
      setHasSeenLayersIntro(false);
      setDemoMode(false);
      setCircleMode('member');
      setNotifications([]);
      setIntros([]);
      await persistOnboarding({
        hasSignedUp: true,
        hasCompletedHowTo: true,
        hasCompletedProfileSetup: false,
        hasSeenLayersIntro: false,
        account: nextAccount,
        demo: false,
      });
      setBadgeCelebrate(true);
      void AsyncStorage.setItem('circle.badge.celebrate', '1');
      void refreshNetwork();
    },
    [persistOnboarding, refreshNetwork]
  );

  /** Existing account sign-in — go straight to the orbit. */
  const enterReturningUser = useCallback(
    async (nextAccount: AccountState) => {
      setAccount(nextAccount);
      setHasSignedUp(true);
      setHasCompletedHowTo(true);
      setHasCompletedProfileSetup(true);
      setHasSeenLayersIntro(true);
      setDemoMode(false);
      setCircleMode('member');
      await persistOnboarding({
        hasSignedUp: true,
        hasCompletedHowTo: true,
        hasCompletedProfileSetup: true,
        hasSeenLayersIntro: true,
        account: nextAccount,
        demo: false,
      });
      void refreshNetwork();
      // Intros hydrate via onboarding-ready effect + tab focus.
    },
    [persistOnboarding, refreshNetwork]
  );

  const dismissBadge = useCallback(() => {
    setBadgeCelebrate(false);
    void AsyncStorage.setItem('circle.badge.celebrate', 'seen');
  }, []);

  /** Founder account/UI retired — no special mode. */
  const recognizeFounder = useCallback(() => {
    setIsAppFounder(false);
    setDemoMode(false);
    setCircleMode('member');
  }, []);

  /** Demo mode removed — kept as no-op so old callers compile. */
  const enterDemo = useCallback(async () => {
    showToast('Demo mode is gone. Create an account to continue');
  }, [showToast]);

  /** Pull own profile from API so photo/name edits from another device (or re-sync) show up. */
  const refreshMyProfile = useCallback(async () => {
    if (!apiEnabled || demoModeRef.current) return;
    const token = await getApiToken();
    if (!token) return;
    try {
      const me = await api.me(token);
      if (!me.ok || !me.profile) return;
      const pr = me.profile as Record<string, unknown>;
      const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
      const list = (v: unknown) =>
        Array.isArray(v) && v.length ? (v as string[]) : undefined;
      setProfile((prev) => {
        const serverPhoto = str(pr.photo);
        const next: ProfileState = {
          ...prev,
          name: str(pr.name) || prev.name,
          location: str(pr.location) ?? prev.location,
          profession: str(pr.profession) ?? prev.profession,
          company: str(pr.company) ?? prev.company,
          pronouns: str(pr.pronouns) ?? prev.pronouns,
          interests: list(pr.interests) || prev.interests,
          photo: isShareablePhoto(serverPhoto)
            ? serverPhoto!
            : hasRealPhoto(prev.photo)
              ? prev.photo
              : defaultAvatar(),
          linkedinHandle:
            str(pr.linkedin_handle) || str(pr.linkedinHandle) || prev.linkedinHandle,
          openTo: str(pr.open_to) || str(pr.openTo) || prev.openTo,
          dateOfBirth:
            normalizeDobIso(str(pr.date_of_birth) || str(pr.dateOfBirth) || '') ||
            prev.dateOfBirth ||
            '',
        };
        if (!isShareablePhoto(serverPhoto) && hasRealPhoto(prev.photo)) {
          void (async () => {
            const share = await toShareablePhoto(prev.photo);
            if (share) await api.updateProfile(token, { photo: share });
          })().catch(() => {});
        }
        void AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
        return next;
      });
    } catch {
      /* best-effort */
    }
  }, []);

  /** Wipe every account-scoped cache so the next account on this phone starts blank. */
  const resetLocalAccount = useCallback(async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const stale = keys.filter(
        (k) =>
          (k.startsWith('circle.') || k.startsWith('mycircle.')) &&
          !DEVICE_SCOPED_KEYS.has(k)
      );
      if (stale.length) await AsyncStorage.multiRemove(stale);
    } catch {
      /* best-effort */
    }
    setProfile(blankProfile());
    setPrivacy(DEFAULT_PRIVACY);
    setNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS);
    setSaved([]);
    setIntros(INITIAL_INTROS);
    setNotes([]);
    setNotifications(INITIAL_NOTIFICATIONS);
    setRecentConnections([]);
    setConnectAsks([]);
    setFirstMutualLanded(false);
    setKnownPeople([]);
    setConnectionRecords([]);
    setInviteRewards([]);
    removedKnownRef.current = { ids: new Set(), phones: new Set() };
    pendingCircleUntilRef.current.clear();
    setLiveNetwork({ first: [], second: [] });
    setNetworkFirst([]);
    setNetworkSecond([]);
    seenNotifIdsRef.current = null;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await authSignOut();
    } catch {
      /* still clear local session */
    }
    await resetLocalAccount();
    // Persist first so a remounted Index never rehydrates as signed-in.
    await persistOnboarding({
      hasSignedUp: false,
      hasCompletedHowTo: false,
      hasCompletedProfileSetup: false,
      hasSeenLayersIntro: false,
      account: DEFAULT_ACCOUNT,
      demo: false,
    });
    setHasSignedUp(false);
    setHasCompletedHowTo(false);
    setHasCompletedProfileSetup(false);
    setHasSeenLayersIntro(false);
    setDemoMode(false);
    setIsAppFounder(false);
    setCircleMode('member');
    setTourMode('off');
    setBadgeCelebrate(false);
    setAccount(DEFAULT_ACCOUNT);
    showToast('Signed out');
  }, [persistOnboarding, resetLocalAccount, showToast]);

  const deleteAccount = useCallback(async () => {
    if (demoModeRef.current) {
      await signOut();
      return true;
    }
    try {
      const token = await getApiToken();
      if (!token) {
        showToast('Sign in again to delete your account.');
        return false;
      }
      const res = await api.deleteAccount(token);
      if (!res.ok) {
        showToast(res.error || 'Could not delete account.');
        return false;
      }
      await signOut();
      showToast('Account deleted');
      return true;
    } catch {
      showToast('Could not delete account.');
      return false;
    }
  }, [signOut, showToast]);

  const demoModeRef = useRef(false);
  demoModeRef.current = demoMode;

  const updateProfile = useCallback(async (
    patch: Partial<ProfileState> & { contactChannel?: string; contactHandle?: string }
  ) => {
    const prevSnapshot = profileRef.current;
    // Optimistic local update — reverted if the server rejects.
    setProfile((p) => {
      const { contactChannel: _ch, contactHandle: _h, ...profilePatch } = patch;
      const next = {
        ...p,
        ...profilePatch,
      };
      if (patch.name && !patch.photo && (!p.photo || p.photo.includes('dicebear.com') || p.photo.startsWith('local:'))) {
        next.photo = defaultAvatar();
      }
      void AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
      return next;
    });
    if (!apiEnabled || demoModeRef.current) return { ok: true as const };
    const keys = [
      'name',
      'location',
      'profession',
      'company',
      'pronouns',
      'photo',
      'interests',
      'linkedinHandle',
      'openTo',
      'dateOfBirth',
    ] as const;
    const body: Record<string, unknown> = {};
    for (const k of keys) {
      const v = patch[k];
      if (v === undefined) continue;
      if (k === 'dateOfBirth') {
        const dob = normalizeDobIso(String(v || ''));
        if (dob) body.dateOfBirth = dob;
        continue;
      }
      if (k === 'photo') {
        const photo = String(v || '');
        // Local file URIs never persist. Skip them so the rest of the profile can save.
        if (!photo || isShareablePhoto(photo)) body.photo = photo;
        continue;
      }
      body[k] = v;
    }
    // Circle Pulse only — never persist off-app preferred channels from the client.
    if (patch.contactChannel !== undefined || patch.contactHandle !== undefined) {
      body.contactChannel = 'mycircle';
      body.contactHandle = '';
    }
    if (!Object.keys(body).length) return { ok: true as const };

    const revertLocal = () => {
      setProfile(prevSnapshot);
      void AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(prevSnapshot));
    };

    const fail = (error: string) => {
      revertLocal();
      showToast(error, { tone: 'error' });
      return { ok: false as const, error };
    };

    try {
      if (
        patch.dateOfBirth !== undefined &&
        !normalizeDobIso(String(patch.dateOfBirth || ''))
      ) {
        return fail('Date of birth is required.');
      }
      const token = await getApiToken();
      if (!token) return fail('Sign in again to save your profile');
      let res = await api.updateProfile(token, body);
      if (!res.ok && /could not reach|request failed \(5\d\d\)/i.test(res.error || '')) {
        res = await api.updateProfile(token, body);
      }
      if (!res.ok) return fail(res.error || 'Could not save profile');
      // Pull fresh /me so local profile matches what peers will see on Orbit.
      void refreshMyProfile();
      void refreshNetwork();
      return { ok: true as const };
    } catch {
      return fail('Could not save profile');
    }
  }, [showToast, refreshNetwork, refreshMyProfile]);

  const rememberPerson = useCallback(
    (personId: string, category?: SavedCategory) => {
      const person = getPerson(personId);
      const pocket = category || person?.category || 'Other';
      setSaved((prev) => {
        if (prev.some((s) => s.personId === personId)) {
          return prev.map((s) => (s.personId === personId ? { ...s, category: pocket } : s));
        }
        return [
          ...prev,
          {
            personId,
            category: pocket,
            note: person?.via ? `Saved through ${person.via}.` : 'Saved from Discover.',
          },
        ];
      });
      showToast(`Saved to ${pocket}`);
    },
    [showToast]
  );

  const removeSaved = useCallback(
    (personId: string) => {
      setSaved((prev) => prev.filter((s) => s.personId !== personId));
      showToast('Removed from saved');
    },
    [showToast]
  );

  const moveSaved = useCallback((personId: string, category: SavedCategory) => {
    setSaved((prev) =>
      prev.map((s) => (s.personId === personId ? { ...s, category } : s))
    );
  }, []);

  const isSaved = useCallback(
    (personId: string) => saved.some((s) => s.personId === personId),
    [saved]
  );

  const persistIntros = useCallback((next: IntroRequest[]) => {
    setIntros(next);
    void AsyncStorage.setItem(INTROS_KEY, JSON.stringify(next));
  }, []);

  const refreshIntros = useCallback(async () => {
    if (!apiEnabled || demoMode) return;
    const token = await getApiToken();
    if (!token) return;
    const res = await api.intros(token);
    if (!res.ok) return;
    persistIntros(res.intros || []);
  }, [demoMode, persistIntros]);

  const refreshNotes = useCallback(async () => {
    if (!apiEnabled || demoMode) return;
    const token = await getApiToken();
    if (!token) return;
    const res = await api.notes(token);
    if (!res.ok) return;
    setNotes(res.threads || []);
  }, [demoMode]);

  const refreshNotifications = useCallback(async () => {
    if (!apiEnabled || demoMode) return;
    const token = await getApiToken();
    if (!token) return;
    const res = await api.notifications(token);
    if (!res.ok) return;
    const remote = (res.notifications || []).map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      time: n.time_label || 'Recently',
      personId: n.person_id,
      unread: !!n.unread,
      action:
        n.action === 'connect' ||
        n.action === 'intro' ||
        n.action === 'note' ||
        n.action === 'invite_confirm' ||
        n.action === 'pulse_link'
          ? (n.action as 'connect' | 'intro' | 'note' | 'invite_confirm' | 'pulse_link')
          : undefined,
      askId: n.ask_id || undefined,
    }));
    setNotifications((prev) => {
      // Server list is source of truth. Keep only local placeholders that
      // have not landed on the server yet (connect ask / retention nudge).
      const remoteIds = new Set(remote.map((n) => n.id));
      const localOnly = prev.filter(
        (n) =>
          !remoteIds.has(n.id) &&
          (n.id.startsWith('note-') || n.id.startsWith('vague-'))
      );
      return [...remote, ...localOnly]
        .filter((n) => !clearedNotifIdsRef.current.has(n.id))
        .map((n) => polishNotification(n, introsRef.current));
    });
    const primed = seenNotifIdsRef.current;
    if (primed === null) {
      seenNotifIdsRef.current = new Set(remote.map((n) => n.id));
      return;
    }
    const settings = notificationSettingsRef.current;
    for (const n of remote) {
      if (primed.has(n.id) || !n.unread) continue;
      primed.add(n.id);
      if (isBridgeContactNotice(n, introsRef.current)) continue;
      const isNote =
        n.action === 'note' || (!!n.askId && n.askId.startsWith('note_'));
      const opensNote = noteOpenForNotification(n, introsRef.current);
      if ((isNote || n.action === 'pulse_link') && !settings.notes) continue;
      if ((n.action === 'connect' || n.action === 'invite_confirm') && !settings.newConnections) {
        continue;
      }
      if (
        !isNote &&
        n.action !== 'connect' &&
        n.action !== 'invite_confirm' &&
        !settings.intros
      ) {
        continue;
      }
      const threadId =
        opensNote && 'threadId' in opensNote
          ? opensNote.threadId
          : n.askId?.startsWith('note_')
            ? n.askId
            : null;
      const url = threadId
        ? `/pulse/${threadId}`
        : opensNote && 'peerId' in opensNote
          ? `/pulse/new?peerId=${encodeURIComponent(opensNote.peerId)}${
              opensNote.introId ? `&introId=${encodeURIComponent(opensNote.introId)}` : ''
            }`
          : n.action === 'pulse_link'
            ? '/privacy-settings'
            : n.action === 'connect' || n.action === 'invite_confirm'
              ? n.personId
                ? `/person/${n.personId}`
                : '/connect'
              : '/introductions';
      void notifyInboxItem({ id: n.id, title: n.title, body: n.body, url });
    }
  }, [demoMode]);

  const refreshLive = useCallback(async () => {
    await Promise.all([
      refreshNetwork(),
      refreshMyProfile(),
      refreshIntros(),
      refreshNotifications(),
      refreshNotes(),
    ]);
  }, [refreshNetwork, refreshMyProfile, refreshIntros, refreshNotifications, refreshNotes]);

  useEffect(() => {
    if (!onboardingReady || !hasSignedUp || demoMode) return;
    void refreshLive();
    // Near-live: peers see Circle/photo/profile/intro changes within ~8s while app is open.
    const id = setInterval(() => {
      void refreshLive();
    }, 8000);
    const onApp = (state: AppStateStatus) => {
      if (state === 'active') void refreshLive();
    };
    const sub = AppState.addEventListener('change', onApp);
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [onboardingReady, hasSignedUp, demoMode, refreshLive]);

  // Ask for banners, then register remote push. Re-save the token when the app returns.
  useEffect(() => {
    if (!onboardingReady || !hasSignedUp || demoMode || !apiEnabled) return;
    let cancelled = false;
    const syncPush = async () => {
      primeNotificationHandler();
      await requestInboxPermission();
      const token = await getApiToken();
      if (!token || cancelled) return;
      const { registerAndUploadPushToken } = await import('@/lib/pushNotifications');
      if (cancelled) return;
      await registerAndUploadPushToken(token);
    };
    void syncPush();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncPush();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [onboardingReady, hasSignedUp, demoMode]);

  const fetchPersonCircle = useCallback(
    async (personId: string) => {
      if (demoMode) {
        const { getNeighbors } = await import('@/constants/mockData');
        return getNeighbors(personId).filter((p) => p.id !== 'me');
      }
      const localFoF = () =>
        networkSecondRef.current.filter(
          (p) =>
            p.id !== personId &&
            (p.viaId === personId || (p.bridges || []).some((b) => b.id === personId))
        );
      if (!apiEnabled) return localFoF();
      const token = await getApiToken();
      if (!token) return localFoF();
      const res = await api.personCircle(token, personId);
      if (!res.ok) return localFoF();
      // Server list is the privacy source of truth — don't merge stale local FoF.
      return ((res.people || []) as Person[]).filter(
        (p) => p && p.id && p.id !== personId
      );
    },
    [demoMode]
  );

  const respondIntro = useCallback(
    async (id: string, action: 'accept' | 'decline', opts?: { note?: string }) => {
      const noteCheck = validateIntroNote(opts?.note || '');
      if (!noteCheck.ok) {
        showToast(noteCheck.error);
        return false;
      }
      const note = noteCheck.note;
      if (apiEnabled && !demoMode) {
        const token = await getApiToken();
        if (token) {
          const res = await api.respondIntro(token, id, action, { note });
          if (!res.ok) {
            showToast(res.error);
            return false;
          }
          await refreshIntros();
          // Reveal ghost identity once Pulse is open.
          if (action === 'accept') void refreshNetwork();
          if (action === 'decline') {
            hapticWarning();
            showToast('Dismissed');
          } else if (res.status === 'awaiting_target') {
            hapticSuccess();
            showToast(note ? 'Approved with a note' : 'Approved · waiting on them to open Pulse');
          } else if (res.status === 'channel_open') {
            hapticSuccess();
            showToast('Pulse open');
          } else {
            hapticSuccess();
            showToast('Done');
          }
          return true;
        }
      }
      persistIntros(
        intros.map((i) => {
          if (i.id !== id) return i;
          if (action === 'decline') return { ...i, status: 'declined' as const };
          if (i.status === 'pending' && i.kind !== 'offer_help')
            return {
              ...i,
              status: 'awaiting_target' as const,
              bridgeNote: note || i.bridgeNote,
            };
          if (i.status === 'awaiting_target')
            return {
              ...i,
              status: 'channel_open' as const,
              channelRevealed: true,
              targetNote: note || i.targetNote,
            };
          return { ...i, status: 'accepted' as const, bridgeNote: note || i.bridgeNote };
        })
      );
      if (action === 'decline') {
        hapticWarning();
        showToast('Dismissed');
      } else {
        hapticSuccess();
        showToast('Updated');
      }
      return true;
    },
    [demoMode, intros, persistIntros, refreshIntros, refreshNetwork, showToast]
  );

  const pushIntro = useCallback(
    async (draft: IntroRequest, apiBody: Record<string, unknown>): Promise<boolean> => {
      if (apiEnabled && !demoMode) {
        const token = await getApiToken();
        if (!token) {
          showToast('Sign in again to send intros');
          return false;
        }
        const res = await api.createIntro(token, apiBody);
        if (!res.ok) {
          showToast(res.error);
          return false;
        }
        await refreshIntros();
        return true;
      }
      persistIntros([draft, ...intros]);
      return true;
    },
    [demoMode, intros, persistIntros, refreshIntros, showToast]
  );

  const requestIntro = useCallback(
    (personId: string, reason?: string, bridgeOpt?: { id?: string; name?: string }) => {
      const person = getPerson(personId);
      if (!person) return false;
      const bridges = personBridges(person);
      const chosen =
        (bridgeOpt?.id && bridges.find((b) => b.id === bridgeOpt.id)) ||
        (bridgeOpt?.name && bridges.find((b) => b.name === bridgeOpt.name)) ||
        (bridgeOpt?.id || bridgeOpt?.name ? bridgeOpt : undefined) ||
        bridges[0];
      const bridgeId = chosen?.id || person.viaId || undefined;
      const bridge = bridgeId ? getPerson(bridgeId) : undefined;
      if (isKnownLayer(person) || isKnownLayer(bridge)) {
        showToast('Add them to Circle first, then ask for an intro');
        return false;
      }
      // Live Pulse chat (or waiting on reply) — don't ask for another intro.
      if (hasActiveMessageLink(personId, notes)) {
        showToast('You already have a chat open with them');
        return false;
      }
      if (hasPendingIntroTo(personId, intros)) {
        showToast('Intro already in progress');
        return false;
      }
      if (!canRequestIntroTo(personId, notes, intros)) {
        showToast('You can’t ask for an intro right now', { tone: 'error' });
        return false;
      }
      const blocked = introOptOutMessage(person, bridge);
      if (blocked) {
        showToast(blocked, { tone: 'error' });
        return false;
      }
      void recordIntent({ kind: 'profile_view', professionOrQuery: person.profession });
      const mutual = chosen?.name || bridge?.name || person.via || 'Mutual friend';
      const reasonCheck = validateIntroNote(reason || '');
      if (!reasonCheck.ok) {
        showToast(reasonCheck.error, { tone: 'error' });
        return false;
      }
      const cleanReason = reasonCheck.note;
      const now = Date.now();
      const draft: IntroRequest = {
        id: `intro-${now}`,
        type: 'sent',
        kind: 'ask_bridge',
        fromName: profile.name || 'You',
        toName: person.confidential ? 'Confidential' : person.name,
        toId: personId,
        bridgeName: mutual,
        bridgeId,
        reason: cleanReason,
        mutual,
        status: 'pending',
        targetConfidential: !!person.confidential || !!person.ghostToSecond,
        createdAt: now,
      };
      if (!bridgeId) {
        showToast('Pick who should introduce you');
        return false;
      }
      void (async () => {
        const ok = await pushIntro(draft, {
          kind: 'ask_bridge',
          toId: personId,
          toName: draft.toName,
          bridgeId,
          bridgeName: mutual,
          reason: cleanReason,
          targetConfidential: draft.targetConfidential,
        });
        if (ok) {
          showToast(`Intro requested · waiting on ${mutual.split(' ')[0]}`);
        }
      })();
      return true;
    },
    [profile.name, pushIntro, showToast, notes, intros]
  );

  const askHerToIntroduce = useCallback(
    async (bridge: Person, target: Person, note?: string) => {
      if (isKnownLayer(bridge)) {
        showToast('Add them to Circle first, then ask for an intro');
        return;
      }
      if (hasActiveMessageLink(target.id, notes)) {
        showToast('You already have a chat open with them', { tone: 'warm' });
        return;
      }
      const pending = pendingIntroAsk(target.id, intros);
      if (pending) {
        showToast(pendingIntroAskMessage(pending, target.firstName || target.name), {
          tone: 'warm',
        });
        return;
      }
      if (!canRequestIntroTo(target.id, notes, intros)) {
        showToast('You can’t ask for an intro right now', { tone: 'error' });
        return;
      }
      const blocked = introOptOutMessage(target, bridge);
      if (blocked) {
        showToast(blocked, { tone: 'error' });
        return;
      }
      const reasonCheck = validateIntroNote(note || '');
      if (!reasonCheck.ok) {
        showToast(reasonCheck.error, { tone: 'error' });
        return;
      }
      const cleanReason = reasonCheck.note;
      const draft: IntroRequest = {
        id: `intro-${Date.now()}`,
        type: 'sent',
        kind: 'ask_her_circle',
        fromName: profile.name || 'You',
        toName: target.confidential ? 'Confidential' : target.name,
        toId: target.id,
        bridgeName: bridge.name,
        bridgeId: bridge.id,
        reason: cleanReason,
        mutual: bridge.name,
        status: 'pending',
        targetConfidential: !!target.confidential || !!target.ghostToSecond,
      };
      const ok = await pushIntro(draft, {
        kind: 'ask_her_circle',
        toId: target.id,
        toName: draft.toName,
        bridgeId: bridge.id,
        bridgeName: bridge.name,
        reason: cleanReason,
        targetConfidential: draft.targetConfidential,
      });
      if (ok) showToast(`Asked ${bridge.firstName} to introduce you`);
    },
    [profile.name, pushIntro, showToast, notes, intros]
  );

  const offerHelp = useCallback(
    async (person: Person, note: string) => {
      const draft: IntroRequest = {
        id: `intro-${Date.now()}`,
        type: 'sent',
        kind: 'offer_help',
        fromName: profile.name || 'You',
        toName: person.name,
        toId: person.id,
        bridgeName: person.name,
        bridgeId: person.id,
        reason: note.trim(),
        mutual: person.name,
        status: 'pending',
      };
      const ok = await pushIntro(draft, {
        kind: 'offer_help',
        toId: person.id,
        toName: person.name,
        bridgeId: person.id,
        bridgeName: person.name,
        reason: note.trim(),
      });
      if (ok) showToast(`Offer sent to ${person.firstName}`);
    },
    [profile.name, pushIntro, showToast]
  );

  const introduceHerTo = useCallback(
    async (person: Person, fromMyCircle: Person) => {
      if (!allowsIntroRequests(person)) {
        showToast(`${person.firstName || person.name} is not taking intro requests`);
        return;
      }
      if (!allowsIntroRequests(fromMyCircle)) {
        showToast(`${fromMyCircle.firstName || fromMyCircle.name} is not taking intro requests`);
        return;
      }
      const draft: IntroRequest = {
        id: `intro-${Date.now()}`,
        type: 'sent',
        kind: 'introduce_her',
        fromName: profile.name || 'You',
        toName: fromMyCircle.name,
        toId: fromMyCircle.id,
        bridgeName: person.name,
        bridgeId: person.id,
        reason: '',
        mutual: person.name,
        status: 'pending',
      };
      const ok = await pushIntro(draft, {
        kind: 'introduce_her',
        toId: fromMyCircle.id,
        toName: fromMyCircle.name,
        bridgeId: person.id,
        bridgeName: person.name,
      });
      if (ok) {
        showToast(`Offered to introduce ${person.firstName} to ${fromMyCircle.firstName}`);
      }
    },
    [profile.name, pushIntro, showToast]
  );

  const markNotificationsRead = useCallback(async () => {
    setNotifications((prev) => {
      if (!prev.some((n) => n.unread)) return prev;
      return prev.map((n) => (n.unread ? { ...n, unread: false } : n));
    });
    if (!apiEnabled || demoModeRef.current) return;
    try {
      const token = await getApiToken();
      if (!token) return;
      await api.markNotificationsRead(token);
    } catch {
      /* local clear still applied */
    }
  }, []);

  const clearNotifications = useCallback(async () => {
    setNotifications((prev) => {
      for (const n of prev) clearedNotifIdsRef.current.add(n.id);
      return [];
    });
    if (!apiEnabled || demoModeRef.current) return;
    try {
      const token = await getApiToken();
      if (!token) return;
      await api.clearNotifications(token);
    } catch {
      /* kept off this device either way */
    }
  }, []);

  const clearNotification = useCallback(async (id: string) => {
    const key = String(id || '').trim();
    if (!key) return;
    clearedNotifIdsRef.current.add(key);
    setNotifications((prev) => prev.filter((n) => n.id !== key));
    if (!apiEnabled || demoModeRef.current) return;
    try {
      const token = await getApiToken();
      if (!token) return;
      await api.clearNotification(token, key);
    } catch {
      /* kept off this device either way */
    }
  }, []);

  const toggleNotificationSetting = useCallback((key: keyof NotificationSettings) => {
    setNotificationSettings((prev) => {
      const nextOn = !prev[key];
      const next = { ...prev, [key]: nextOn };
      void AsyncStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(next));
      if (nextOn) {
        void requestInboxPermission();
        if (apiEnabled && !demoModeRef.current) {
          void (async () => {
            const token = await getApiToken();
            if (!token) return;
            const { registerAndUploadPushToken } = await import('@/lib/pushNotifications');
            await registerAndUploadPushToken(token);
          })();
        }
      }
      if (apiEnabled && !demoModeRef.current) {
        setNotificationSaving(true);
        setNotificationError(null);
        void (async () => {
          try {
            const token = await getApiToken();
            if (!token) {
              setNotificationError('Sign in again to sync notifications.');
              return;
            }
            const res = await api.updateNotificationSettings(token, { [key]: nextOn });
            if (!res.ok) {
              setNotificationError(res.error || 'Could not save notification settings.');
              return;
            }
            if (res.notificationPrefs) {
              const synced = normalizeNotificationSettings(res.notificationPrefs);
              setNotificationSettings(synced);
              void AsyncStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(synced));
            }
          } catch {
            setNotificationError('Could not reach Circle servers.');
          } finally {
            setNotificationSaving(false);
          }
        })();
      }
      return next;
    });
  }, []);

  const togglePrivacy = useCallback((key: keyof PrivacySettings) => {
    setPrivacy((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      void AsyncStorage.setItem(PRIVACY_KEY, JSON.stringify(next));
      if (apiEnabled && !demoModeRef.current) {
        setPrivacySaving(true);
        setPrivacyError(null);
        void (async () => {
          try {
            const token = await getApiToken();
            if (!token) {
              setPrivacyError('Sign in again to sync privacy.');
              return;
            }
            const res = await api.updatePrivacy(token, { [key]: next[key] });
            if (!res.ok) {
              setPrivacyError(res.error || 'Could not save privacy.');
              return;
            }
            if (res.privacy) {
              const synced = normalizePrivacy(res.privacy);
              setPrivacy(synced);
              void AsyncStorage.setItem(PRIVACY_KEY, JSON.stringify(synced));
            }
          } catch {
            setPrivacyError('Could not reach Circle servers.');
          } finally {
            setPrivacySaving(false);
          }
        })();
      }
      return next;
    });
  }, []);

  const heldAs = useCallback((personId?: string, phones?: string[]) => {
    return heldLayerFor({
      personId,
      phones,
      knownPeople: knownPeopleRef.current,
      circlePeople: networkFirstRef.current,
    });
  }, []);

  const alreadyHeld = (person: Person, phones?: string[]) =>
    heldLayerFor({
      personId: person.id,
      phones: [person.pendingPhone, ...(phones || [])],
      knownPeople: knownPeopleRef.current,
      circlePeople: networkFirstRef.current,
    });

  const softAddKnown = useCallback(
    (person: Person) => {
      const held = alreadyHeld(person);
      if (held) {
        showToast(held === 'circle' ? 'Already in Circle' : 'Already in Known');
        return;
      }
      clearKnownRemoved(person);
      const next = [
        { ...person, degree: 1 as const, layer: 'known' as const },
        ...knownPeople.filter((p) => p.id !== person.id),
      ];
      persistKnown(next);
      persistRecords([
        {
          personId: person.id,
          layer: 'known',
          method: (person.source as ConnectionMethod) || 'contacts',
          howWeMet: person.howWeMet || 'Contacts',
          metAt: person.metAt || Date.now(),
          source: person.source === 'search' ? 'search' : 'contacts',
        },
        ...connectionRecords.filter((r) => r.personId !== person.id),
      ]);
      // Server: link if they have an account, else pending phone → notify on join.
      if (!demoMode && apiEnabled) {
        void (async () => {
          const token = (await getApiToken()) || undefined;
          if (!token) {
            showToast('Sign in to save Known');
            return;
          }
          const isLocal =
            person.id.startsWith('contact:') || person.id.startsWith('invite:');
          const res = await api.softKnown(
            {
              personId: isLocal ? undefined : person.id,
              phone: person.pendingPhone,
              name: person.name,
            },
            token
          );
          if (!res.ok) {
            showToast(res.error || 'Could not save Known');
            return;
          }
          if (res.mode === 'circle' && res.personId) {
            landCircleFromKnown(res.personId, res.name || person.name, person.id);
            return;
          }
          if (res.personId && res.personId !== person.id) {
            persistKnown([
              { ...person, id: res.personId, name: res.name || person.name, layer: 'known', degree: 1 },
              ...knownPeople.filter((p) => p.id !== person.id && p.id !== res.personId),
            ]);
          }
          void refreshNetwork();
          showToast(
            person.pendingPhone && isLocal
              ? `${person.firstName} saved as Known · we’ll notify you when they join`
              : `${person.firstName} saved to Known`
          );
        })();
        return;
      }
      showToast(
        person.pendingPhone && (person.id.startsWith('contact:') || person.id.startsWith('invite:'))
          ? `${person.firstName} saved as Known · we’ll notify you when they join`
          : `${person.firstName} saved to Known`
      );
    },
    [
      knownPeople,
      connectionRecords,
      persistKnown,
      persistRecords,
      showToast,
      demoMode,
      landCircleFromKnown,
      refreshNetwork,
      clearKnownRemoved,
    ]
  );

  const confirmAddKnownPeople = useCallback(
    async (people: Person[]) => {
      const ownPhone = phoneKey10(account.phone);
      const eligible = people.filter(
        (p) =>
          p?.id &&
          p.name?.trim() &&
          !alreadyHeld(p) &&
          !(ownPhone && phoneKey10(p.pendingPhone) === ownPhone)
      );
      if (!eligible.length) return 0;
      const room = Math.max(0, MAX_KNOWN - knownPeopleRef.current.length);
      if (!room) {
        showToast(`Known is full · ${MAX_KNOWN} people max`);
        return 0;
      }
      if (eligible.length > room) {
        showToast(`Known holds ${MAX_KNOWN} · added the first ${room}`);
      }
      const picks = eligible.slice(0, room).map((p) => ({
        ...p,
        degree: 1 as const,
        layer: 'known' as const,
        source: 'contacts' as const,
        howWeMet: p.howWeMet || 'Contacts',
      }));
      picks.forEach((p) => clearKnownRemoved(p));
      const pickIds = new Set(picks.map((p) => p.id));
      persistRecords([
        ...picks.map((p) => ({
          personId: p.id,
          layer: 'known' as const,
          method: 'contacts' as ConnectionMethod,
          howWeMet: 'Contacts',
          metAt: Date.now(),
          source: 'contacts' as const,
        })),
        ...connectionRecordsRef.current.filter((r) => !pickIds.has(r.personId)),
      ]);

      // Drip into the orbit a few at a time so bubbles float in instead of one heavy rebuild.
      const dripped = new Promise<void>((resolve) => {
        let i = 0;
        const step = () => {
          const batch = picks.slice(i, i + KNOWN_DRIP_BATCH);
          i += KNOWN_DRIP_BATCH;
          const have = new Set(knownPeopleRef.current.map((p) => p.id));
          persistKnown([...batch.filter((p) => !have.has(p.id)), ...knownPeopleRef.current]);
          if (i < picks.length) setTimeout(step, KNOWN_DRIP_MS);
          else resolve();
        };
        step();
      });

      if (demoMode || !apiEnabled) return picks.length;

      // Server saves run in the background; the screen never waits on them.
      void (async () => {
        knownSaveInFlightRef.current += 1;
        try {
          const token = (await getApiToken()) || undefined;
          if (!token) {
            showToast('Sign in to save Known');
            return;
          }
          type Outcome = { p: (typeof picks)[number]; res: Awaited<ReturnType<typeof api.softKnown>> };
          const outcomes: Outcome[] = [];
          let next = 0;
          const worker = async () => {
            while (next < picks.length) {
              const p = picks[next++];
              const isLocal = p.id.startsWith('contact:') || p.id.startsWith('invite:');
              const res = await api.softKnown(
                { personId: isLocal ? undefined : p.id, phone: p.pendingPhone, name: p.name },
                token
              );
              outcomes.push({ p, res });
            }
          };
          await Promise.all(
            Array.from({ length: Math.min(KNOWN_SAVE_CONCURRENCY, picks.length) }, worker)
          );
          await dripped;

          let failed = 0;
          let circled = 0;
          const drop = new Set<string>();
          const remap = new Map<string, Person>();
          for (const { p, res } of outcomes) {
            if (!res.ok) {
              failed += 1;
              continue;
            }
            if (res.mode === 'circle' && res.personId) {
              drop.add(p.id);
              drop.add(res.personId);
              if (!res.alreadyConnected) {
                circled += 1;
                landCircleFromKnown(res.personId, res.name || p.name, p.id, { quiet: true });
              }
              continue;
            }
            if (res.personId && res.personId !== p.id) {
              remap.set(p.id, {
                ...p,
                id: res.personId,
                name: res.name || p.name,
                layer: 'known',
                degree: 1,
              });
            }
          }
          if (drop.size || remap.size) {
            const seen = new Set<string>();
            const merged: Person[] = [];
            for (const row of knownPeopleRef.current) {
              if (drop.has(row.id)) continue;
              const out = remap.get(row.id) || row;
              if (seen.has(out.id)) continue;
              seen.add(out.id);
              merged.push(out);
            }
            persistKnown(merged);
          }
          void refreshNetwork();
          if (failed) {
            showToast(failed === 1 ? 'One contact didn’t save' : `${failed} contacts didn’t save`);
          } else if (circled === 1) {
            hapticSuccess();
            showToast('Mutual Known · now in Circle');
          } else if (circled > 1) {
            hapticSuccess();
            showToast(`${circled} mutual Knowns · now in Circle`);
          }
        } finally {
          knownSaveInFlightRef.current = Math.max(0, knownSaveInFlightRef.current - 1);
        }
      })();
      return picks.length;
    },
    [persistKnown, persistRecords, demoMode, landCircleFromKnown, refreshNetwork, showToast, account.phone, clearKnownRemoved]
  );

  const makeItReal = useCallback(
    (personId: string) => {
      const person = knownPeople.find((p) => p.id === personId) || getPerson(personId);
      if (!person || !isKnownLayer(person)) {
        showToast('They’re already in Circle');
        return;
      }
      showToast(
        `Save is one-way until they save you too. Phrase or QR still works if they haven’t.`
      );
    },
    [knownPeople, showToast]
  );

  const isKnown = useCallback(
    (personId: string) => {
      const p = knownPeople.find((x) => x.id === personId) || getPerson(personId);
      return isKnownLayer(p);
    },
    [knownPeople]
  );

  const markReachedOut = useCallback(
    (personId: string) => {
      const now = Date.now();
      const exists = connectionRecords.some((r) => r.personId === personId);
      persistRecords(
        exists
          ? connectionRecords.map((r) =>
              r.personId === personId ? { ...r, lastReachedOutAt: now } : r
            )
          : [
              {
                personId,
                layer: 'circle',
                method: 'manual',
                lastReachedOutAt: now,
                metAt: now,
              },
              ...connectionRecords,
            ]
      );
    },
    [connectionRecords, persistRecords]
  );

  const registerInvite = useCallback(
    (inviteeId: string, inviteeName: string) => {
      // Invites always land in Known — never a Circle edge.
      const knownPerson: Person = {
        id: inviteeId,
        name: inviteeName,
        firstName: inviteeName.split(/\s+/)[0] || inviteeName,
        profession: 'Invited',
        location: '',
        interests: [],
        bio: '',
        degree: 1,
        layer: 'known',
        source: 'invite',
        howWeMet: 'Send invite',
        metAt: Date.now(),
        color: '#C4A574',
        initials: inviteeName
          .split(/\s+/)
          .map((n) => n[0])
          .join('')
          .slice(0, 2)
          .toUpperCase(),
        photo: defaultAvatar(inviteeId),
      };
      const nextKnown = [
        knownPerson,
        ...knownPeople.filter((p) => p.id !== inviteeId),
      ];
      persistKnown(nextKnown);
      persistRecords([
        {
          personId: inviteeId,
          layer: 'known',
          method: 'invite',
          howWeMet: 'Send invite · Known until you both add each other',
          metAt: Date.now(),
          source: 'invite',
        },
        ...connectionRecords.filter((r) => r.personId !== inviteeId),
      ]);

      const next: InviteRewardState[] = [
        {
          inviteeId,
          inviteeName,
          status: 'pending',
          reward: 'reconnect_perk',
          perk: 'extra_intro_asks',
        },
        ...inviteRewards.filter((i) => i.inviteeId !== inviteeId),
      ];
      setInviteRewards(next);
      void AsyncStorage.setItem(INVITES_KEY, JSON.stringify(next));
      showToast(`${knownPerson.firstName} invited · saved to Known`);
    },
    [inviteRewards, knownPeople, connectionRecords, persistKnown, persistRecords, showToast]
  );

  const maybeUnlockInviteReward = useCallback(
    (inviteeId: string) => {
      const active = inviteeIsActive({
        verifiedPhone: !!account.phone,
        profileComplete: hasCompletedProfileSetup,
        hasReconnectOrIntro: true,
      });
      if (!active) return;
      setInviteRewards((prev) => {
        const next = prev.map((i) =>
          i.inviteeId === inviteeId
            ? { ...i, status: 'rewarded' as const, unlockedAt: Date.now() }
            : i
        );
        void AsyncStorage.setItem(INVITES_KEY, JSON.stringify(next));
        if (next.some((i) => i.inviteeId === inviteeId && i.status === 'rewarded')) {
          showToast('Invite reward unlocked. More intro asks while they stay active');
        }
        return next;
      });
    },
    [account.phone, hasCompletedProfileSetup, showToast]
  );
  const confirmCatchUp = useCallback(
    (personId: string) => {
      markReachedOut(personId);
      maybeUnlockInviteReward(personId);
    },
    [markReachedOut, maybeUnlockInviteReward]
  );

  const removeFromCircle = useCallback(
    async (personId: string) => {
      if (!personId || personId === 'me') return false;
      pendingCircleUntilRef.current.delete(personId);
      const nextRecs = connectionRecordsRef.current.filter((r) => r.personId !== personId);
      connectionRecordsRef.current = nextRecs;
      persistRecords(nextRecs);
      setNetworkFirst((prev) => {
        const next = prev.filter((p) => p.id !== personId);
        setLiveNetwork({ first: next, second: getLiveNetwork().second });
        void AsyncStorage.setItem(CIRCLE_CACHE_KEY, JSON.stringify(next));
        return next;
      });
      const token = await getApiToken();
      if (token && apiEnabled) {
        const res = await api.removeFromCircle(token, personId);
        if (!res.ok) {
          showToast(res.error || 'Could not remove');
          await refreshNetwork();
          return false;
        }
      }
      hapticWarning();
      showToast('Removed from Circle');
      await refreshNetwork();
      return true;
    },
    [persistRecords, refreshNetwork, showToast]
  );

  const removeFromKnown = useCallback(
    async (personId: string) => {
      if (!personId || personId === 'me') return false;
      const current = knownPeopleRef.current.find((p) => p.id === personId);
      if (!current) {
        showToast('That person is not in Known');
        return false;
      }
      markKnownRemoved(current);
      persistKnown(knownPeopleRef.current.filter((p) => p.id !== personId));
      persistRecords(connectionRecordsRef.current.filter((r) => r.personId !== personId));
      const token = await getApiToken();
      if (token && apiEnabled) {
        const res = await api.removeKnown(token, personId, current.pendingPhone);
        if (!res.ok) {
          clearKnownRemoved(current);
          persistKnown([current, ...knownPeopleRef.current.filter((p) => p.id !== personId)]);
          showToast(res.error || 'Could not remove from Known');
          await refreshNetwork();
          return false;
        }
      }
      hapticWarning();
      showToast('Removed from Known');
      await refreshNetwork();
      return true;
    },
    [clearKnownRemoved, markKnownRemoved, persistKnown, persistRecords, refreshNetwork, showToast]
  );

  const addConnection = useCallback(
    (
      personId: string,
      opts?: { method?: ConnectionMethod; howWeMet?: string; name?: string }
    ) => {
      setRecentConnections((prev) =>
        prev.includes(personId) ? prev : [personId, ...prev]
      );
      const method = opts?.method || 'link';
      pendingCircleUntilRef.current.set(personId, Date.now() + 20_000);
      persistKnown(knownPeople.filter((p) => p.id !== personId));
      const rec: ConnectionRecord = {
        personId,
        layer: 'circle',
        method,
        howWeMet: opts?.howWeMet || `Add to Circle · ${method}`,
        metAt: Date.now(),
      };
      persistRecords([rec, ...connectionRecords.filter((r) => r.personId !== personId)]);
      const snap = snapshotCirclePerson(personId, opts?.name, getPerson(personId) || undefined);
      setNetworkFirst((prev) => {
        const next = [snap, ...prev.filter((p) => p.id !== personId)];
        setLiveNetwork({ first: next, second: getLiveNetwork().second });
        void AsyncStorage.setItem(CIRCLE_CACHE_KEY, JSON.stringify(next));
        return next;
      });
      hapticSuccess();
      showToast(opts?.name ? `In Circle with ${opts.name.split(' ')[0]}` : 'In Circle');
      // Pull server network so Orbit rebuilds (Discover already used networkFirst).
      void refreshNetwork();
    },
    [showToast, knownPeople, connectionRecords, persistKnown, persistRecords, refreshNetwork]
  );

  const sendConnectAsk = useCallback(
    async (toWord: string, kind: 'word' | 'link' = 'word') => {
      const target = normalizeWord(kind === 'link' ? toWord.replace(/-/g, ' ') : toWord);
      if (!target || !target.includes(' ')) {
        return { ok: false as const, error: 'Enter their two-word identifier.' };
      }
      const userId = await getIdentityId();
      const mine = await claimLiveWord(userId);
      if (normalizeWord(mine.word) === target) {
        return { ok: false as const, error: 'That is your word. Ask them for theirs.' };
      }
      const ask: ConnectAsk = {
        id: `ask-${Date.now()}`,
        fromName: profile.name?.trim() || 'You',
        fromWord: mine.word,
        toWord: target,
        kind,
        status: 'pending',
        createdAt: Date.now(),
      };
      setConnectAsks((prev) => {
        const next = [ask, ...prev].slice(0, 40);
        void AsyncStorage.setItem(ASKS_KEY, JSON.stringify(next));
        return next;
      });
      setNotifications((prev) => [
        {
          id: `note-${ask.id}`,
          title: 'Connection request',
          body: `${ask.fromName} wants to connect. Open Add and enter the word they read you.`,
          time: 'Just now',
          unread: true,
          action: 'connect',
          askId: ask.id,
        },
        ...prev,
      ]);
      showToast('Request sent. They confirm with your word.');
      void import('@/lib/analytics').then((m) =>
        m.trackConnectAsk({ kind, toWord: target, fromWord: mine.word })
      );
      return { ok: true as const, fromWord: mine.word };
    },
    [profile.name, showToast]
  );

  const confirmConnectAsk = useCallback(
    (id: string, senderWord: string) => {
      const typed = normalizeWord(senderWord);
      const ask = connectAsks.find((a) => a.id === id && a.status === 'pending');
      if (!ask || typed !== normalizeWord(ask.fromWord)) return false;
      const next = connectAsks.map((a) =>
        a.id === id ? { ...a, status: 'connected' as const } : a
      );
      setConnectAsks(next);
      void AsyncStorage.setItem(ASKS_KEY, JSON.stringify(next));
      showToast(`Connected with ${ask.fromName}`);
      void import('@/lib/analytics').then((m) =>
        m.trackConnect({ name: ask.fromName, kind: ask.kind })
      );
      return true;
    },
    [connectAsks, showToast]
  );

  useEffect(() => {
    if (demoMode || firstMutualLanded || networkFirst.length === 0) return;
    setFirstMutualLanded(true);
    void AsyncStorage.setItem(FIRST_MUTUAL_KEY, 'done');
  }, [demoMode, firstMutualLanded, networkFirst.length]);

  const startTour = useCallback(() => {
    setBadgeCelebrate(false);
    setTourStepState(0);
    setTourMode('tour');
  }, []);

  const dismissTour = useCallback(() => {
    setTourMode('off');
    setTourStepState(0);
    void AsyncStorage.setItem('circle.guide.v2', 'done');
  }, []);

  const setTourStep = useCallback((step: number) => {
    setTourStepState(step);
    setTourMode('tour');
  }, []);

  const pendingIntroCount = useMemo(
    () => intros.filter(isActionableReceivedIntro).length,
    [intros]
  );

  const pendingNoteCount = useMemo(
    () => notes.filter((t) => t.unread && t.status === 'open').length,
    [notes]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.unread && !isBridgeContactNotice(n, intros)).length,
    [notifications, intros]
  );

  /**
   * Bell matches Updates: unread inbox rows + intros/invites that still need a tap.
   * Pulse unread stays on the Intros Pulse list, not this badge.
   */
  const attentionCount = useMemo(() => {
    const actionableAskIds = new Set(
      intros.filter(isActionableReceivedIntro).map((i) => i.id)
    );
    const inviteConfirms = notifications.filter(
      (n) => n.action === 'invite_confirm' && n.askId
    );
    const inviteAskIds = new Set(
      inviteConfirms.map((n) => n.askId).filter((id): id is string => !!id)
    );
    const unreadNotifs = notifications.filter(
      (n) =>
        n.unread &&
        !isBridgeContactNotice(n, intros) &&
        !(n.askId && actionableAskIds.has(n.askId)) &&
        !(n.askId && inviteAskIds.has(n.askId))
    );
    return unreadNotifs.length + pendingIntroCount + inviteConfirms.length;
  }, [intros, notifications, pendingIntroCount]);

  useEffect(() => {
    if (!onboardingReady || !hasSignedUp || demoMode) return;
    void refreshIntros();
  }, [onboardingReady, hasSignedUp, demoMode, refreshIntros]);

  const value = useMemo(
    () => ({
      onboardingReady,
      hasSignedUp,
      hasCompletedHowTo,
      hasCompletedProfileSetup,
      hasSeenLayersIntro,
      account,
      completeSignup,
      completeHowTo,
      completeProfileSetup,
      completeLayersIntro,
      enterFromLanding,
      enterReturningUser,
      signOut,
      deleteAccount,
      resetLocalAccount,
      demoMode,
      enterDemo,
      isAppFounder,
      recognizeFounder,
      badgeCelebrate,
      dismissBadge,
      updateAccount,
      profile,
      updateProfile,
      saved,
      rememberPerson,
      removeSaved,
      moveSaved,
      isSaved,
      intros,
      pendingIntroCount,
      attentionCount,
      respondIntro,
      requestIntro,
      askHerToIntroduce,
      offerHelp,
      introduceHerTo,
      refreshIntros,
      refreshNotifications,
      notes,
      pendingNoteCount,
      refreshNotes,
      fetchPersonCircle,
      notifications,
      markNotificationsRead,
      clearNotifications,
      clearNotification,
      unreadCount,
      notificationSettings,
      toggleNotificationSetting,
      notificationSaving,
      notificationError,
      privacy,
      togglePrivacy,
      privacySaving,
      privacyError,
      recentConnections,
      addConnection,
      removeFromCircle,
      removeFromKnown,
      knownPeople,
      softAddKnown,
      confirmAddKnownPeople,
      makeItReal,
      isKnown,
      heldAs,
      connectionRecords,
      markReachedOut,
      confirmCatchUp,
      inviteRewards,
      registerInvite,
      maybeUnlockInviteReward,
      connectAsks,
      sendConnectAsk,
      confirmConnectAsk,
      tourMode,
      tourStep,
      firstMutualLanded,
      startTour,
      dismissTour,
      setTourStep,
      toast,
      showToast,
      clearToast,
      networkFirst,
      networkSecond,
      refreshNetwork,
    }),
    [
      onboardingReady,
      hasSignedUp,
      hasCompletedHowTo,
      hasCompletedProfileSetup,
      hasSeenLayersIntro,
      account,
      completeSignup,
      completeHowTo,
      completeProfileSetup,
      completeLayersIntro,
      enterFromLanding,
      enterReturningUser,
      signOut,
      deleteAccount,
      resetLocalAccount,
      demoMode,
      enterDemo,
      isAppFounder,
      recognizeFounder,
      badgeCelebrate,
      dismissBadge,
      updateAccount,
      profile,
      updateProfile,
      saved,
      rememberPerson,
      removeSaved,
      moveSaved,
      isSaved,
      intros,
      pendingIntroCount,
      attentionCount,
      respondIntro,
      requestIntro,
      askHerToIntroduce,
      offerHelp,
      introduceHerTo,
      refreshIntros,
      refreshNotifications,
      notes,
      pendingNoteCount,
      refreshNotes,
      fetchPersonCircle,
      notifications,
      markNotificationsRead,
      clearNotifications,
      clearNotification,
      unreadCount,
      notificationSettings,
      toggleNotificationSetting,
      notificationSaving,
      notificationError,
      privacy,
      togglePrivacy,
      privacySaving,
      privacyError,
      recentConnections,
      addConnection,
      removeFromCircle,
      removeFromKnown,
      knownPeople,
      softAddKnown,
      confirmAddKnownPeople,
      makeItReal,
      isKnown,
      heldAs,
      connectionRecords,
      markReachedOut,
      confirmCatchUp,
      inviteRewards,
      registerInvite,
      maybeUnlockInviteReward,
      connectAsks,
      sendConnectAsk,
      confirmConnectAsk,
      tourMode,
      tourStep,
      firstMutualLanded,
      startTour,
      dismissTour,
      setTourStep,
      toast,
      showToast,
      clearToast,
      networkFirst,
      networkSecond,
      refreshNetwork,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export type { Person };
