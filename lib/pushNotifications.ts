/**
 * Register for Expo remote push (Pulse / intros when the app is backgrounded).
 * Requires a production/dev build with APNs credentials — Expo Go cannot receive remote push on SDK 53+.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { api } from '@/lib/api';
import { requestInboxPermission } from '@/lib/introNotifications';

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
    const granted = await requestInboxPermission();
    if (!granted) return null;

    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('default', {
        name: 'Circle',
        importance: N.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const pid = projectId();
    if (!pid) return null;

    const push = await N.getExpoPushTokenAsync({ projectId: pid });
    const token = push?.data;
    if (!token) return null;

    const saved = await api.registerPushToken(authToken, {
      token,
      platform: Platform.OS,
    });
    if (!saved.ok) {
      console.warn('push token upload failed', saved.error);
      return null;
    }
    return token;
  } catch (err) {
    console.warn('push register failed', err);
    return null;
  }
}
