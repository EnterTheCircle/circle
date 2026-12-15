import Constants from 'expo-constants';

/**
 * True only inside Expo Go (store client).
 * Standalone / TestFlight / production builds are always false.
 */
export function isExpoPreview(): boolean {
  return Constants.appOwnership === 'expo';
}
