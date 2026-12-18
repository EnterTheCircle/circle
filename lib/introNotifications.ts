import { Platform } from 'react-native';

type PermissionSettings = {
  status: string;
  granted?: boolean;
  ios?: { status?: number };
};

type NotificationContent = {
  title?: string | null;
  body?: string | null;
  data?: Record<string, unknown>;
};

type NotificationsModule = {
  IosAuthorizationStatus: { PROVISIONAL: number };
  AndroidImportance: { HIGH: number };
  setNotificationHandler: (handler: {
    handleNotification: (notification: {
      request: { content: NotificationContent };
    }) => Promise<{
      shouldShowBanner: boolean;
      shouldShowList: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
    }>;
  }) => void;
  setNotificationChannelAsync: (
    id: string,
    channel: { name: string; importance: number; vibrationPattern?: number[] }
  ) => Promise<unknown>;
  getPermissionsAsync: () => Promise<PermissionSettings>;
  requestPermissionsAsync: (permissions?: {
    ios?: { allowAlert?: boolean; allowBadge?: boolean; allowSound?: boolean };
  }) => Promise<PermissionSettings>;
  scheduleNotificationAsync: (req: {
    identifier?: string;
    content: {
      title: string;
      body: string;
      sound?: string;
      data?: Record<string, unknown>;
    };
    trigger: null;
  }) => Promise<string>;
  addNotificationResponseReceivedListener: (
    listener: (response: {
      notification: { request: { content: { data?: Record<string, unknown> } } };
    }) => void
  ) => { remove: () => void };
  getLastNotificationResponse: () => {
    notification: { request: { content: { data?: Record<string, unknown> } } };
  } | null;
  clearLastNotificationResponse: () => void;
};

let cached: NotificationsModule | null | undefined;
let handlerConfigured = false;
const recentAlerts = new Map<string, number>();
const ALERT_DEDUPE_MS = 25_000;

function getNotifications(): NotificationsModule | null {
  if (Platform.OS === 'web') return null;
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('expo-notifications') as NotificationsModule;
  } catch {
    cached = null;
  }
  return cached;
}

function alertKey(title?: string | null, body?: string | null) {
  return `${String(title || '').trim()}|${String(body || '').trim()}`;
}

function recentlyShown(title?: string | null, body?: string | null) {
  const key = alertKey(title, body);
  if (!key || key === '|') return false;
  const at = recentAlerts.get(key);
  return typeof at === 'number' && Date.now() - at < ALERT_DEDUPE_MS;
}

function rememberAlert(title?: string | null, body?: string | null) {
  const key = alertKey(title, body);
  if (!key || key === '|') return;
  recentAlerts.set(key, Date.now());
  if (recentAlerts.size > 40) {
    const cutoff = Date.now() - ALERT_DEDUPE_MS;
    for (const [k, at] of recentAlerts) {
      if (at < cutoff) recentAlerts.delete(k);
    }
  }
}

function ensureHandler(N: NotificationsModule) {
  if (handlerConfigured) return;
  handlerConfigured = true;
  N.setNotificationHandler({
    handleNotification: async (notification) => {
      const title = notification?.request?.content?.title;
      const body = notification?.request?.content?.body;
      // Same alert can arrive as a remote push and again from inbox polling.
      const duplicate = recentlyShown(title, body);
      rememberAlert(title, body);
      return {
        shouldShowBanner: !duplicate,
        shouldShowList: true,
        shouldPlaySound: !duplicate,
        shouldSetBadge: false,
      };
    },
  });
}

function notificationsAllowed(N: NotificationsModule, settings: PermissionSettings) {
  return Boolean(
    settings.granted ||
      settings.status === 'granted' ||
      settings.ios?.status === N.IosAuthorizationStatus.PROVISIONAL
  );
}

function urlFromResponse(response: {
  notification: { request: { content: { data?: Record<string, unknown> } } };
} | null) {
  const url = response?.notification?.request?.content?.data?.url;
  return typeof url === 'string' && url.startsWith('/') ? url : null;
}

async function ensureAndroidChannel(N: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync('default', {
    name: 'Circle',
    importance: N.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  });
}

export async function requestInboxPermission(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  try {
    ensureHandler(N);
    await ensureAndroidChannel(N);
    const existing = await N.getPermissionsAsync();
    if (notificationsAllowed(N, existing)) return true;
    const asked = await N.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    return notificationsAllowed(N, asked);
  } catch {
    return false;
  }
}

/** Local banner when a live inbox item arrives, including while the app is open. */
export async function notifyInboxItem(opts: {
  id?: string;
  title: string;
  body: string;
  url: string;
}): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  try {
    if (recentlyShown(opts.title, opts.body)) return true;
    const ok = await requestInboxPermission();
    if (!ok) return false;
    await N.scheduleNotificationAsync({
      identifier: opts.id ? `inbox-${opts.id}` : undefined,
      content: {
        title: opts.title,
        body: opts.body,
        sound: 'default',
        data: { url: opts.url },
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Send a real local push notification for an intro request, deep-linking to /introductions.
 * No-ops gracefully on web or if notifications permission is declined.
 */
export async function notifyIntroRequest(opts: {
  fromName: string;
  bridgeName: string;
  toName: string;
  reason?: string;
}): Promise<boolean> {
  const note = opts.reason?.trim() ? `: "${opts.reason.trim()}"` : '';
  return notifyInboxItem({
    title: `Intro request for ${opts.bridgeName.split(' ')[0]}`,
    body: `${opts.fromName} asked you for an intro to ${opts.toName}${note}`,
    url: '/introductions',
  });
}

/** Subscribe to notification taps and invoke `onNavigate` with the deep-link path. */
export function subscribeIntroNotificationTaps(
  onNavigate: (url: string) => void
): () => void {
  const N = getNotifications();
  if (!N) return () => {};
  try {
    ensureHandler(N);
    const handle = (response: {
      notification: { request: { content: { data?: Record<string, unknown> } } };
    } | null) => {
      const url = urlFromResponse(response);
      if (!url) return;
      onNavigate(url);
      N.clearLastNotificationResponse();
    };
    handle(N.getLastNotificationResponse());
    const sub = N.addNotificationResponseReceivedListener((response) => {
      handle(response);
    });
    return () => sub.remove();
  } catch {
    return () => {};
  }
}

/** Keep the handler warm so a banner can appear as soon as the app is signed in. */
export function primeNotificationHandler() {
  const N = getNotifications();
  if (!N) return;
  try {
    ensureHandler(N);
  } catch {
    /* permission flow retries later */
  }
}
