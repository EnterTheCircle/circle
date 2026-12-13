/**
 * Join / download URLs.
 * Circle invites no longer use shareable deep links — phrase + QR only.
 * Download share points at the App Store listing.
 */

/** App Store listing (ASC app id 6843691614). */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6843691614';

/** Custom-scheme deep link for installed builds (internal redeem only). */
export function appJoinUrl(code: string) {
  const c = encodeURIComponent(String(code || '').trim());
  return `mycircle://join/${c}`;
}

/** @deprecated Prefer APP_STORE_URL for shares — invite links are retired. */
export function publicJoinUrl(code: string) {
  return appJoinUrl(code);
}

/** Clean download invite — logo/name in copy; opens App Store. */
export function downloadShareMessage(inviteeFirstName?: string) {
  const who = inviteeFirstName ? `${inviteeFirstName}, j` : 'J';
  return `${who}oin me on Circle.\n\nThe world is more connected than you know.\n\n${APP_STORE_URL}`;
}

/** @deprecated Use downloadShareMessage — deep-link invites removed. */
export function inviteShareMessage(code: string, inviteeFirstName?: string) {
  void code;
  return downloadShareMessage(inviteeFirstName);
}
