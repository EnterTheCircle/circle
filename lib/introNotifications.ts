import { AppState, Platform } from 'react-native';

type PermissionSettings = {
  status: string;
  granted?: boolean;
  ios?: { status?: number };
};

type NotificationsModule = {
  IosAuthorizationStatus: { PROVISIONAL: number };
  setNotificationHandler: (handler: {
    handleNotification: () => Promise<{
      shouldShowBanner: boolean;
      shouldShowList: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
    }>;
  }) => void;
  getPermissionsAsync: () => Promise<PermissionSettings>;
  requestPermissionsAsync: (permissions?: {
    ios?: { allowAlert?: boolean; allowBadge?: boolean; allowSound?: boolean };
  }) => Promise<PermissionSettings>;
  scheduleNotificationAsync: (req: {
    content: { title: string; body: string; data?: Record<string, unknown> };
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

function ensureHandler(N: NotificationsModule) {
  if (handlerConfigured) return;
  handlerConfigured = true;
  N.setNotificationHandler({
    handleNotification: async () => {
      // Foreground inbox polling already raises a local banner. Remote pushes
      // should alert when the app is backgrounded or closed.
      const foreground = AppState.currentState === 'active';
      return {
        shouldShowBanner: !foreground,
        shouldShowList: true,
        shouldPlaySound: !foreground,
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

export async function requestInboxPermission(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  try {
    ensureHandler(N);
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

/** Local banner on the receiving device when a live inbox item arrives. */
export async function notifyInboxItem(opts: {
  title: string;
  body: string;
  url: string;
}): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  try {
    const ok = await requestInboxPermission();
    if (!ok) return false;
    await N.scheduleNotificationAsync({
      content: {
        title: opts.title,
        body: opts.body,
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
  const note = opts.reason?.trim() ? ` — "${opts.reason.trim()}"` : '';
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
