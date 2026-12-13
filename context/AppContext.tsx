import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  getPerson,
  isActionableReceivedIntro,
  isMockPersonId,
  personBridges,
  setCircleMode,
  setKnownNetwork,
  setLiveNetwork,
} from '@/constants/mockData';
import type { ConnectionMethod, ConnectionRecord, InviteRewardState } from '@/lib/circleLayers';
import { inviteeIsActive, isKnownLayer } from '@/lib/circleLayers';
import { recordIntent, vagueRetentionCopy } from '@/lib/intentSignals';
import { getApiToken, getSession, signOut as authSignOut } from '@/lib/circleAuth';
import { api, apiEnabled } from '@/lib/api';
import { claimLiveWord, getIdentityId, normalizeWord } from '@/lib/identityCode';
import { loadFiveContactPreviews } from '@/lib/deviceContacts';

export type AddFiveKnownResult =
  | { ok: true; added: number }
  | { ok: false; reason: 'permission' | 'empty' | 'unavailable'; message: string };

export type PreviewFiveContactsResult =
  | { ok: true; people: Person[] }
  | { ok: false; reason: 'permission' | 'empty' | 'unavailable'; message: string };

const ONBOARDING_KEY = 'mycircle.onboarding.v1';
const PROFILE_KEY = 'mycircle.profile.v1';
const PRIVACY_KEY = 'mycircle.privacy.v1';

/** Old demo copy that used to ship as Maya's bio — scrub from storage forever. */
const SAMPLE_BIO_MARKERS = [
  'this is what circle looks like before you add your own people',
  'sample circle.',
  'sample circle. this is what',
];

function scrubProfileBio(bio: string | undefined | null): string {
  const raw = (bio || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (SAMPLE_BIO_MARKERS.some((m) => lower.includes(m))) return '';
  return raw;
}
const ASKS_KEY = 'circle.connect.asks.v1';
const INTROS_KEY = 'circle.intros.v1';
const KNOWN_KEY = 'circle.known.v1';
const RECORDS_KEY = 'circle.connections.v1';
const INVITES_KEY = 'circle.invites.v1';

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
  professional: boolean;
  sharedInterests: boolean;
  localDiscoveries: boolean;
  verification: boolean;
};

export type PrivacySettings = {
  showProfession: boolean;
  showInterests: boolean;
  allowFoFDiscovery: boolean;
  allowIntroRequests: boolean;
  shareProfessionalConnections: boolean;
  /** Appear as “Confidential” to friends-of-friends */
  ghostToSecond: boolean;
};

const DEFAULT_PRIVACY: PrivacySettings = {
  showProfession: true,
  showInterests: true,
  allowFoFDiscovery: true,
  allowIntroRequests: true,
  shareProfessionalConnections: false,
  ghostToSecond: false,
};

function normalizePrivacy(raw: unknown): PrivacySettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    showProfession: src.showProfession !== false,
    showInterests: src.showInterests !== false,
    allowFoFDiscovery: src.allowFoFDiscovery !== false,
    allowIntroRequests: src.allowIntroRequests !== false,
    shareProfessionalConnections: !!src.shareProfessionalConnections,
    ghostToSecond: !!src.ghostToSecond,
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
  /** Optional pronouns — free text, e.g. she/her. */
  pronouns: string;
  bio: string;
  interests: string[];
  /** Spoken languages — collected in post-enter setup. */
  languages: string[];
  /** Profile photo URI (generated default or user-picked). */
  photo: string;
  /** Early member badge */
  first10k: boolean;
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
  completeProfileSetup: () => Promise<void>;
  completeLayersIntro: () => Promise<void>;
  /** Web marketing path: signup + skip how-to in one step */
  enterFromLanding: (account: AccountState) => Promise<void>;
  /** Returning sign-in — skip make-this-you and layers explainer. */
  enterReturningUser: (account: AccountState) => Promise<void>;
  /** Clear session / onboarding (web sign out) */
  signOut: () => Promise<void>;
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
  updateProfile: (patch: Partial<ProfileState>) => void;
  saved: SavedPerson[];
  rememberPerson: (personId: string, category?: SavedCategory) => void;
  removeSaved: (personId: string) => void;
  moveSaved: (personId: string, category: SavedCategory) => void;
  isSaved: (personId: string) => boolean;
  intros: IntroRequest[];
  pendingIntroCount: number;
  respondIntro: (id: string, action: 'accept' | 'decline') => Promise<void>;
  /** 2nd-degree: ask a specific mutual (or primary via) to intro you to this person */
  requestIntro: (
    personId: string,
    reason?: string,
    bridge?: { id?: string; name?: string }
  ) => boolean;
  /** 1st: ask them to intro you to someone in their circle (no why) */
  askHerToIntroduce: (bridge: Person, target: Person) => Promise<void>;
  /** 1st: offer help with optional short note */
  offerHelp: (person: Person, note: string) => Promise<void>;
  /** 1st: introduce them to someone in your circle (no why) */
  introduceHerTo: (person: Person, fromMyCircle: Person) => Promise<void>;
  refreshIntros: () => Promise<void>;
  fetchPersonCircle: (personId: string) => Promise<Person[]>;
  notifications: AppNotification[];
  markNotificationsRead: () => void;
  unreadCount: number;
  notificationSettings: NotificationSettings;
  toggleNotificationSetting: (key: keyof NotificationSettings) => void;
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
  /** Preview up to five device contacts — does not write Known until confirm. */
  previewFiveContacts: () => Promise<PreviewFiveContactsResult>;
  /** Soft-add a confirmed preview list into Known (consentful; never sample data). */
  confirmAddKnownPeople: (people: Person[]) => number;
  /** @deprecated Prefer preview + confirmAddKnownPeople for consentful first-run. */
  addFiveKnown: () => Promise<AddFiveKnownResult>;
  makeItReal: (personId: string) => void;
  isKnown: (personId: string) => boolean;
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
  startTour: () => void;
  dismissTour: () => void;
  setTourStep: (step: number) => void;
  toast: string | null;
  showToast: (message: string) => void;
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
  contactChannel: 'whatsapp',
  contactHandle: '',
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [onboardingReady, setOnboardingReady] = useState(false);
  const [hasSignedUp, setHasSignedUp] = useState(false);
  const [hasCompletedHowTo, setHasCompletedHowTo] = useState(false);
  const [hasCompletedProfileSetup, setHasCompletedProfileSetup] = useState(false);
  const [hasSeenLayersIntro, setHasSeenLayersIntro] = useState(false);
  const [account, setAccount] = useState<AccountState>(DEFAULT_ACCOUNT);
  const [profile, setProfile] = useState<ProfileState>({
    name: ME.name,
    location: ME.location,
    profession: ME.profession,
    company: '',
    linkedinHandle: '',
    pronouns: '',
    bio: '',
    interests: ME.interests,
    languages: [],
    photo: defaultAvatar('circle-member'),
    first10k: true,
  });
  const [saved, setSaved] = useState<SavedPerson[]>([]);
  const [intros, setIntros] = useState<IntroRequest[]>(INITIAL_INTROS);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>({
    newConnections: true,
    professional: true,
    sharedInterests: true,
    localDiscoveries: true,
    verification: true,
  });
  const [privacy, setPrivacy] = useState<PrivacySettings>(DEFAULT_PRIVACY);
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [recentConnections, setRecentConnections] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [connectAsks, setConnectAsks] = useState<ConnectAsk[]>([]);
  const [tourMode, setTourMode] = useState<'off' | 'welcome' | 'tour'>('off');
  const [tourStep, setTourStepState] = useState(0);
  const [demoMode, setDemoMode] = useState(false);
  const [isAppFounder, setIsAppFounder] = useState(false);
  const [badgeCelebrate, setBadgeCelebrate] = useState(false);
  const [networkFirst, setNetworkFirst] = useState<Person[]>([]);
  const [networkSecond, setNetworkSecond] = useState<Person[]>([]);
  const [knownPeople, setKnownPeople] = useState<Person[]>([]);
  const [connectionRecords, setConnectionRecords] = useState<ConnectionRecord[]>([]);
  const [inviteRewards, setInviteRewards] = useState<InviteRewardState[]>([]);

  const persistKnown = useCallback((people: Person[]) => {
    setKnownPeople(people);
    setKnownNetwork(people);
    void AsyncStorage.setItem(KNOWN_KEY, JSON.stringify(people));
  }, []);

  const persistRecords = useCallback((recs: ConnectionRecord[]) => {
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
    const first = ((res.first || []) as Person[]).filter((p) => !isMockPersonId(p.id));
    const second = ((res.second || []) as Person[]).filter((p) => !isMockPersonId(p.id));
    setLiveNetwork({ first, second });
    setNetworkFirst(first);
    setNetworkSecond(second);
    // Server Known (soft) — merge so QA/seeded Known survives across devices.
    const serverKnown = ((res.known || []) as Person[])
      .filter((p) => !isMockPersonId(p.id))
      .map((p) => ({ ...p, degree: 1 as const, layer: 'known' as const }));
    if (serverKnown.length) {
      setKnownPeople((prev) => {
        const byId = new Map(prev.map((p) => [p.id, p]));
        for (const p of serverKnown) byId.set(p.id, { ...byId.get(p.id), ...p });
        const next = Array.from(byId.values());
        setKnownNetwork(next);
        void AsyncStorage.setItem(KNOWN_KEY, JSON.stringify(next));
        return next;
      });
    }
  }, [demoMode]);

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
        const knownRaw = await AsyncStorage.getItem(KNOWN_KEY);
        if (!cancelled) {
          const people = (knownRaw ? (JSON.parse(knownRaw) as Person[]) : []).filter(
            (p) => !isMockPersonId(p.id)
          );
          setKnownPeople(people);
          setKnownNetwork(people);
          if (knownRaw) {
            void AsyncStorage.setItem(KNOWN_KEY, JSON.stringify(people));
          }
        }
        const recRaw = await AsyncStorage.getItem(RECORDS_KEY);
        if (!cancelled && recRaw) {
          const recs = (JSON.parse(recRaw) as ConnectionRecord[]).filter(
            (r) => !isMockPersonId(r.personId)
          );
          setConnectionRecords(recs);
          void AsyncStorage.setItem(RECORDS_KEY, JSON.stringify(recs));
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
          const bio = scrubProfileBio(parsed.bio);
          const next: ProfileState = {
            name,
            location: parsed.location || '',
            profession: parsed.profession || '',
            company: parsed.company || '',
            linkedinHandle: parsed.linkedinHandle || '',
            pronouns: parsed.pronouns || '',
            bio,
            interests: Array.isArray(parsed.interests) ? parsed.interests : [],
            languages: Array.isArray(parsed.languages) ? parsed.languages : [],
            photo: hasRealPhoto(parsed.photo) ? parsed.photo! : defaultAvatar(),
            first10k: false,
          };
          setProfile(next);
          // Persist scrub so stock portraits / sample bio never come back from storage.
          const photoScrubbed = !hasRealPhoto(parsed.photo) && !!parsed.photo;
          if (bio !== (parsed.bio || '').trim() || photoScrubbed) {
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
            bio: '',
            interests: [],
            languages: [],
            photo: defaultAvatar(),
            first10k: false,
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

        // Hydrate profile + privacy from live API when signed in.
        if (apiEnabled && !onboarding?.demo) {
          try {
            const token = await getApiToken();
            if (token) {
              const me = await api.me(token);
              if (me.ok && me.profile && !cancelled) {
                const pr = me.profile as Record<string, unknown>;
                const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
                const list = (v: unknown) =>
                  Array.isArray(v) && v.length ? (v as string[]) : undefined;
                setProfile((prev) => {
                  const next: ProfileState = {
                    ...prev,
                    name: str(pr.name) || prev.name,
                    location: str(pr.location) ?? prev.location,
                    profession: str(pr.profession) ?? prev.profession,
                    company: str(pr.company) ?? prev.company,
                    pronouns: str(pr.pronouns) ?? prev.pronouns,
                    bio: str(pr.bio) ? scrubProfileBio(str(pr.bio)!) : prev.bio,
                    interests: list(pr.interests) || prev.interests,
                    photo: hasRealPhoto(str(pr.photo)) ? str(pr.photo)! : prev.photo,
                    linkedinHandle:
                      str(pr.linkedin_handle) || str(pr.linkedinHandle) || prev.linkedinHandle,
                  };
                  void AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
                  return next;
                });
                if (pr.privacy) {
                  const nextPriv = normalizePrivacy(pr.privacy);
                  setPrivacy(nextPriv);
                  void AsyncStorage.setItem(PRIVACY_KEY, JSON.stringify(nextPriv));
                }
              }
            }
          } catch {
            /* hydrate is best-effort */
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

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 2400);
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  const updateAccount = useCallback((patch: Partial<AccountState>) => {
    setAccount((prev) => ({ ...prev, ...patch }));
  }, []);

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

  const completeProfileSetup = useCallback(async () => {
    setHasCompletedProfileSetup(true);
    await persistOnboarding({
      hasSignedUp: true,
      hasCompletedHowTo: true,
      hasCompletedProfileSetup: true,
      hasSeenLayersIntro: false,
      account,
    });
  }, [account, persistOnboarding]);

  const completeLayersIntro = useCallback(async () => {
    setHasSeenLayersIntro(true);
    await persistOnboarding({
      hasSignedUp: true,
      hasCompletedHowTo: true,
      hasCompletedProfileSetup: true,
      hasSeenLayersIntro: true,
      account,
    });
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
    showToast('Demo mode is retired — create a real account');
  }, [showToast]);

  useEffect(() => {
    if (!onboardingReady || !hasSignedUp || demoMode) return;
    void refreshNetwork();
    const id = setInterval(() => {
      void refreshNetwork();
    }, 30000);
    return () => clearInterval(id);
  }, [onboardingReady, hasSignedUp, demoMode, refreshNetwork]);

  const signOut = useCallback(async () => {
    try {
      await authSignOut();
    } catch {
      /* still clear local session */
    }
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
    setLiveNetwork({ first: [], second: [] });
    setNetworkFirst([]);
    setNetworkSecond([]);
    showToast('Signed out');
  }, [persistOnboarding, showToast]);

  const demoModeRef = useRef(false);
  demoModeRef.current = demoMode;

  const updateProfile = useCallback((patch: Partial<ProfileState>) => {
    // Sync only the fields being patched so a partial local profile never blanks the server copy.
    if (apiEnabled && !demoModeRef.current) {
      const keys = [
        'name',
        'location',
        'profession',
        'company',
        'pronouns',
        'bio',
        'photo',
        'interests',
        'linkedinHandle',
      ] as const;
      const body: Record<string, unknown> = {};
      for (const k of keys) {
        const v = patch[k];
        if (v === undefined) continue;
        body[k] = k === 'bio' ? scrubProfileBio(v as string) : v;
      }
      if (Object.keys(body).length) {
        void (async () => {
          try {
            const token = await getApiToken();
            if (token) await api.updateProfile(token, body);
          } catch {
            // Local save already happened; server sync is best-effort.
          }
        })();
      }
    }
    setProfile((p) => {
      const next = {
        ...p,
        ...patch,
        bio: patch.bio !== undefined ? scrubProfileBio(patch.bio) : scrubProfileBio(p.bio),
      };
      // Never invent stock portraits — keep empty so UI shows the neutral silhouette.
      if (patch.name && !patch.photo && (!p.photo || p.photo.includes('dicebear.com') || p.photo.startsWith('local:'))) {
        next.photo = defaultAvatar();
      }
      void AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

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

  const fetchPersonCircle = useCallback(
    async (personId: string) => {
      if (demoMode) {
        const { getNeighbors } = await import('@/constants/mockData');
        return getNeighbors(personId).filter((p) => p.id !== 'me');
      }
      if (!apiEnabled) return [];
      const token = await getApiToken();
      if (!token) return [];
      const res = await api.personCircle(token, personId);
      if (!res.ok) return [];
      return (res.people || []) as Person[];
    },
    [demoMode]
  );

  const respondIntro = useCallback(
    async (id: string, action: 'accept' | 'decline') => {
      if (apiEnabled && !demoMode) {
        const token = await getApiToken();
        if (token) {
          const res = await api.respondIntro(token, id, action);
          if (!res.ok) {
            showToast(res.error);
            return;
          }
          await refreshIntros();
          if (action === 'decline') showToast('Introduction declined — they were notified');
          else if (res.status === 'awaiting_target')
            showToast('Approved — waiting on them to share contact');
          else if (res.status === 'channel_open')
            showToast('Contact shared — still not a Circle connection');
          else showToast('Done');
          return;
        }
      }
      persistIntros(
        intros.map((i) => {
          if (i.id !== id) return i;
          if (action === 'decline') return { ...i, status: 'declined' as const };
          if (i.status === 'pending' && i.kind !== 'offer_help')
            return { ...i, status: 'awaiting_target' as const };
          if (i.status === 'awaiting_target')
            return { ...i, status: 'channel_open' as const, channelRevealed: true };
          return { ...i, status: 'accepted' as const };
        })
      );
      showToast(action === 'decline' ? 'Introduction declined — they were notified' : 'Updated');
    },
    [demoMode, intros, persistIntros, refreshIntros, showToast]
  );

  const pushIntro = useCallback(
    async (draft: IntroRequest, apiBody: Record<string, unknown>) => {
      if (apiEnabled && !demoMode) {
        const token = await getApiToken();
        if (token) {
          const res = await api.createIntro(token, apiBody);
          if (!res.ok) {
            showToast(res.error);
            return;
          }
          await refreshIntros();
          return;
        }
      }
      persistIntros([draft, ...intros]);
    },
    [demoMode, intros, persistIntros, refreshIntros, showToast]
  );

  const INTRO_LIMIT_MAX = 5;
  const INTRO_LIMIT_WINDOW_MS = 5 * 24 * 60 * 60 * 1000;

  const isIntroRateLimited = useCallback(() => {
    const cutoff = Date.now() - INTRO_LIMIT_WINDOW_MS;
    const recentSent = intros.filter((i) => {
      if (i.type !== 'sent') return false;
      const ts = i.createdAt ?? (i.id.startsWith('intro-') ? Number(i.id.slice(6)) : 0);
      return Number.isFinite(ts) && ts >= cutoff;
    });
    return recentSent.length >= INTRO_LIMIT_MAX;
  }, [intros]);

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
        showToast('Add to my Circle first — then ask for an intro');
        return false;
      }
      if (isIntroRateLimited()) {
        showToast("You've used your 5 intros for this window.");
        return false;
      }
      void recordIntent({ kind: 'profile_view', professionOrQuery: person.profession });
      const mutual = chosen?.name || bridge?.name || person.via || 'Mutual friend';
      const cleanReason = (reason || '').trim().slice(0, 50);
      const now = Date.now();
      const draft: IntroRequest = {
        id: `intro-${now}`,
        type: 'sent',
        kind: 'ask_bridge',
        fromName: profile.name || 'You',
        toName: person.confidential ? person.profession : person.name,
        toId: personId,
        bridgeName: mutual,
        bridgeId,
        reason: cleanReason,
        mutual,
        status: 'pending',
        targetConfidential: !!person.confidential || person.degree === 2,
        createdAt: now,
      };
      if (!bridgeId) {
        showToast('Pick who should introduce you');
        return false;
      }
      void pushIntro(draft, {
        kind: 'ask_bridge',
        toId: personId,
        toName: draft.toName,
        bridgeId,
        bridgeName: mutual,
        reason: cleanReason,
        targetConfidential: draft.targetConfidential,
      });
      // Bridge is notified server-side — don't local-push on the requester device.
      showToast(`Intro requested · waiting on ${mutual.split(' ')[0]}`);
      return true;
    },
    [isIntroRateLimited, profile.name, pushIntro, showToast]
  );

  const askHerToIntroduce = useCallback(
    async (bridge: Person, target: Person) => {
      if (isKnownLayer(bridge)) {
        showToast('Add to my Circle first — then ask for an intro');
        return;
      }
      const draft: IntroRequest = {
        id: `intro-${Date.now()}`,
        type: 'sent',
        kind: 'ask_her_circle',
        fromName: profile.name || 'You',
        toName: target.confidential ? target.profession : target.name,
        toId: target.id,
        bridgeName: bridge.name,
        bridgeId: bridge.id,
        reason: '',
        mutual: bridge.name,
        status: 'pending',
        targetConfidential: !!target.confidential || target.degree >= 2,
      };
      await pushIntro(draft, {
        kind: 'ask_her_circle',
        toId: target.id,
        toName: draft.toName,
        bridgeId: bridge.id,
        bridgeName: bridge.name,
        targetConfidential: draft.targetConfidential,
      });
      showToast(`Asked ${bridge.firstName} to introduce you`);
    },
    [profile.name, pushIntro, showToast]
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
      await pushIntro(draft, {
        kind: 'offer_help',
        toId: person.id,
        toName: person.name,
        bridgeId: person.id,
        bridgeName: person.name,
        reason: note.trim(),
      });
      showToast(`Offer sent to ${person.firstName}`);
    },
    [profile.name, pushIntro, showToast]
  );

  const introduceHerTo = useCallback(
    async (person: Person, fromMyCircle: Person) => {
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
      await pushIntro(draft, {
        kind: 'introduce_her',
        toId: fromMyCircle.id,
        toName: fromMyCircle.name,
        bridgeId: person.id,
        bridgeName: person.name,
      });
      showToast(`Offered to introduce ${person.firstName} to ${fromMyCircle.firstName}`);
    },
    [profile.name, pushIntro, showToast]
  );

  const markNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      if (!prev.some((n) => n.unread)) return prev;
      return prev.map((n) => (n.unread ? { ...n, unread: false } : n));
    });
  }, []);

  const toggleNotificationSetting = useCallback((key: keyof NotificationSettings) => {
    setNotificationSettings((prev) => ({ ...prev, [key]: !prev[key] }));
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

  const softAddKnown = useCallback(
    (person: Person) => {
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
      showToast(`${person.firstName} — Know them · saved to Known`);
    },
    [knownPeople, connectionRecords, persistKnown, persistRecords, showToast]
  );

  const previewFiveContacts = useCallback(async (): Promise<PreviewFiveContactsResult> => {
    return loadFiveContactPreviews();
  }, []);

  const confirmAddKnownPeople = useCallback(
    (people: Person[]) => {
      const existing = new Set(knownPeople.map((p) => p.id));
      const picks = people
        .filter((p) => p?.id && p.name?.trim() && !existing.has(p.id))
        .slice(0, 5)
        .map((p) => ({
          ...p,
          degree: 1 as const,
          layer: 'known' as const,
          source: 'contacts' as const,
          howWeMet: p.howWeMet || 'Contacts',
        }));
      if (!picks.length) return 0;
      const nextPeople = [...picks, ...knownPeople];
      const nextRecords: ConnectionRecord[] = [
        ...picks.map((p) => ({
          personId: p.id,
          layer: 'known' as const,
          method: 'contacts' as ConnectionMethod,
          howWeMet: 'Contacts',
          metAt: Date.now(),
          source: 'contacts' as const,
        })),
        ...connectionRecords.filter((r) => !picks.some((p) => p.id === r.personId)),
      ];
      persistKnown(nextPeople);
      persistRecords(nextRecords);
      return picks.length;
    },
    [knownPeople, connectionRecords, persistKnown, persistRecords]
  );

  /** Loads preview then adds immediately — prefer preview + confirm in UI. */
  const addFiveKnown = useCallback(async (): Promise<AddFiveKnownResult> => {
    const preview = await loadFiveContactPreviews();
    if (!preview.ok) return preview;
    const added = confirmAddKnownPeople(preview.people);
    return { ok: true, added };
  }, [confirmAddKnownPeople]);

  const makeItReal = useCallback(
    (personId: string) => {
      const person = knownPeople.find((p) => p.id === personId) || getPerson(personId);
      if (!person || !isKnownLayer(person)) {
        showToast('Already in Circle — or not in Known');
        return;
      }
      // Do NOT create a Circle edge here — proof (link/QR/tap/phrase) is required.
      showToast(`Add ${person.firstName} to Circle — both of you need to confirm`);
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
          howWeMet: 'Send invite · Known until mutual proof',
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
          perk: 'cash_5_each',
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
          showToast('Invite reward unlocked — $5 each when they stay active');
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

  const addConnection = useCallback(
    (
      personId: string,
      opts?: { method?: ConnectionMethod; howWeMet?: string; name?: string }
    ) => {
      setRecentConnections((prev) =>
        prev.includes(personId) ? prev : [personId, ...prev]
      );
      const method = opts?.method || 'link';
      persistKnown(knownPeople.filter((p) => p.id !== personId));
      const rec: ConnectionRecord = {
        personId,
        layer: 'circle',
        method,
        howWeMet: opts?.howWeMet || `Add to Circle · ${method}`,
        metAt: Date.now(),
      };
      persistRecords([rec, ...connectionRecords.filter((r) => r.personId !== personId)]);
      showToast('Added to Circle — mutual consent confirmed');
    },
    [showToast, knownPeople, connectionRecords, persistKnown, persistRecords]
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

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const pendingIntroCount = useMemo(
    () => intros.filter(isActionableReceivedIntro).length,
    [intros]
  );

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
      respondIntro,
      requestIntro,
      askHerToIntroduce,
      offerHelp,
      introduceHerTo,
      refreshIntros,
      fetchPersonCircle,
      notifications,
      markNotificationsRead,
      unreadCount,
      notificationSettings,
      toggleNotificationSetting,
      privacy,
      togglePrivacy,
      privacySaving,
      privacyError,
      recentConnections,
      addConnection,
      knownPeople,
      softAddKnown,
      previewFiveContacts,
      confirmAddKnownPeople,
      addFiveKnown,
      makeItReal,
      isKnown,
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
      respondIntro,
      requestIntro,
      askHerToIntroduce,
      offerHelp,
      introduceHerTo,
      refreshIntros,
      fetchPersonCircle,
      notifications,
      markNotificationsRead,
      unreadCount,
      notificationSettings,
      toggleNotificationSetting,
      privacy,
      togglePrivacy,
      privacySaving,
      privacyError,
      recentConnections,
      addConnection,
      knownPeople,
      softAddKnown,
      previewFiveContacts,
      confirmAddKnownPeople,
      addFiveKnown,
      makeItReal,
      isKnown,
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
