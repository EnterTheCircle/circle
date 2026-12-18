import { requireOptionalNativeModule } from 'expo';

/**
 * Copies to the clipboard. Builds made before expo-clipboard was added lack the native module and
 * would crash on import, so this returns false there and callers fall back to the share sheet.
 */
export async function copyText(text: string): Promise<boolean> {
  if (!requireOptionalNativeModule('ExpoClipboard')) return false;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Clipboard = require('expo-clipboard') as typeof import('expo-clipboard');
  await Clipboard.setStringAsync(text);
  return true;
}
