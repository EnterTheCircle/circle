/**
 * BLE advertise-and-scan handshake for hard Circle adds.
 * Uses optional native CircleMesh module (dev builds). Expo Go falls back to sandbox.
 */
import { Platform } from 'react-native';

type Subscription = { remove: () => void };

type CircleMeshNative = {
  start(advertise: string): void;
  setAdvertise(advertise: string): void;
  stop(): void;
  addListener(event: 'onSighting', cb: (e: { uuid: string; rssi: number }) => void): Subscription;
  addListener(event: 'onState', cb: (e: { state: string }) => void): Subscription;
};

let CircleMesh: CircleMeshNative | null = null;
try {
  // Optional — only present in a custom native build that includes modules/circle-mesh.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo') as { requireOptionalNativeModule?: <T>(name: string) => T | null };
  CircleMesh = mod.requireOptionalNativeModule?.<CircleMeshNative>('CircleMesh') ?? null;
} catch {
  CircleMesh = null;
}

export function bleAvailable(): boolean {
  return Platform.OS !== 'web' && !!CircleMesh;
}

/** Stable UUID namespace for Circle peer tokens (service UUID form). */
export function peerTokenToUuid(token: string): string {
  const hex = token.replace(/[^a-fA-F0-9]/g, '').padEnd(32, '0').slice(0, 32);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    '4' + hex.slice(13, 16),
    ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0') + hex.slice(18, 20),
    hex.slice(20, 32),
  ]
    .join('-')
    .toUpperCase();
}

export type BleSighting = { uuid: string; rssi: number };

export type BleSession = {
  stop: () => void;
};

/**
 * Start advertising our token and scanning for peers.
 * Returns null when native BLE is unavailable (caller should use sandbox).
 */
export function startBleHandshake(opts: {
  myToken: string;
  onSighting: (s: BleSighting) => void;
  onState?: (state: string) => void;
}): BleSession | null {
  if (!CircleMesh) return null;
  const advertise = peerTokenToUuid(opts.myToken);
  const sightingSub = CircleMesh.addListener('onSighting', opts.onSighting);
  const stateSub = CircleMesh.addListener('onState', (e) => opts.onState?.(e.state));
  CircleMesh.start(advertise);
  return {
    stop: () => {
      try {
        CircleMesh?.stop();
      } catch {
        /* ignore */
      }
      sightingSub.remove();
      stateSub.remove();
    },
  };
}
