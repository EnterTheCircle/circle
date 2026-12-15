import { Platform } from 'react-native';

type NotificationsModule = {
  setNotificationHandler: (handler: {
    handleNotification: () => Promise<{
      shouldShowBanner: boolean;
      shouldShowList: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
    }>;
  }) => void;
  getPermissionsAsync: () => Promise<{ status: string }>;
  requestPermissionsAsync: () => Promise<{ status: string }>;
  scheduleNotificationAsync: (req: {
    content: { title: string; body: string; data?: Record<string, unknown> };
    trigger: null;
  }) => Promise<string>;
  addNotificationResponseReceivedListener: (
    listener: (response: { notification: { request: { content: { data?: Record<string, unknown> } } } }) => void
  ) => { remove: () => void };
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
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function requestInboxPermission(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  try {
    ensureHandler(N);
    const existing = await N.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const asked = await N.requestPermissionsAsync();
      status = asked.status;
    }
    return status === 'granted';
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
    const sub = N.addNotificationResponseReceivedListener((response) => {
      const url = response?.notification?.request?.content?.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) {
        onNavigate(url);
      }
    });
    return () => sub.remove();
  } catch {
    return () => {};
  }
}
