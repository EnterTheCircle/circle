import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const KEY = 'circle.pendingJoin.v1';

/** Capture ?join= from the URL query when running on web. */
export function captureJoinQueryFromWindow(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const join = params.get('join')?.trim();
    return join || null;
  } catch {
    return null;
  }
}

export async function stashPendingJoin(code: string) {
  await AsyncStorage.setItem(KEY, code);
}

export async function takePendingJoin(): Promise<string | null> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return null;
  await AsyncStorage.removeItem(KEY);
  return raw;
}
