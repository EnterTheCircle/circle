import { Redirect } from 'expo-router';

/** Invite links retired — phrase + QR only for Circle. */
export default function ConnectLinkRetired() {
  return <Redirect href="/connect" />;
}
