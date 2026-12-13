import { Redirect } from 'expo-router';

/** Nearby / Bluetooth retired for now — phrase + QR only for Circle. */
export default function ConnectTapRetired() {
  return <Redirect href="/connect" />;
}
