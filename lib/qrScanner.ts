import type { ComponentType } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type ScannerProps = {
  visible: boolean;
  onClose: () => void;
  onScanned: (data: string) => void;
};

/**
 * The in-app scanner needs the ExpoCamera native module, which only builds made after it was
 * added include. OTA updates also reach older builds, where importing expo-camera would crash,
 * so the scanner module is only loaded when the native side is present.
 */
export function loadQrScanner(): ComponentType<ScannerProps> | null {
  if (Platform.OS === 'web') return null;
  if (!requireOptionalNativeModule('ExpoCamera')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@/components/QrScannerSheet').QrScannerSheet;
}
