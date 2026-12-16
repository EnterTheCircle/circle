/**
 * Register for Expo remote push (Pulse / intros when the app is backgrounded).
 * Requires a production/dev build with APNs credentials — Expo Go is limited.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { api } from '@/lib/api';

type NotificationsModule = typeof import('expo-notifications');

let cached: NotificationsModule | null | undefined;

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

function projectId(): string | undefined {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ||
    Constants.easConfig?.projectId ||
    undefined
  );
}

/** Ask permission, mint Expo push token, POST to API. Returns token or null. */
export async function registerAndUploadPushToken(authToken: string): Promise<string | null> {
  if (!authToken || Platform.OS === 'web') return null;
  const N = getNotifications();
  if (!N) return null;

  try {
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('default', {
        name: 'Circle',
        importance: N.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const allowed = (settings: {
      granted?: boolean;
      ios?: { status?: number };
    }) =>
      Boolean(
        settings.granted ||
          settings.ios?.status === N.IosAuthorizationStatus.PROVISIONAL
      );

    const existing = await N.getPermissionsAsync();
    let granted = allowed(existing);
    if (!granted) {
      const asked = await N.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      granted = allowed(asked);
    }
    if (!granted) return null;

    const pid = projectId();
    if (!pid) return null;

    const push = await N.getExpoPushTokenAsync({ projectId: pid });
    const token = push?.data;
    if (!token) return null;

    await api.registerPushToken(authToken, {
      token,
      platform: Platform.OS,
    });
    return token;
  } catch (err) {
    console.warn('push register failed', err);
    return null;
  }
}
