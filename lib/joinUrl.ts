/**
 * Join / download URLs.
 * - App download: App Store listing
 * - Personal referral: mycircle://join/ref-… → soft-adds inviter onto joiner’s Known
 * - Circle proof QR/link: mycircle://join/c-… (separate; burns after use)
 */

/** App Store listing (ASC app id 6843691614). */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6843691614';

/** TODO: confirm the Play Store listing is live for com.suryakhanna.mycircle. */
export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.suryakhanna.mycircle';

/** Store page for this device. Web and iOS use the App Store listing. */
export function storeListingUrl(os: string) {
  return os === 'android' ? PLAY_STORE_URL : APP_STORE_URL;
}

/** Public HTTPS legal pages (App Store Connect + web). Hosted on Khanna Labs. */
export const PRIVACY_POLICY_URL = 'https://khannalabs.app/privacy';
export const TERMS_OF_USE_URL = 'https://khannalabs.app/terms';

/** Custom-scheme deep link for installed builds. */
export function appJoinUrl(code: string) {
  const c = encodeURIComponent(String(code || '').trim());
  return `mycircle://join/${c}`;
}

/** @deprecated Prefer APP_STORE_URL for bare download shares. */
export function publicJoinUrl(code: string) {
  return appJoinUrl(code);
}

export function isReferralCode(code: string) {
  return /^ref-[a-z0-9]+$/i.test(String(code || '').trim());
}

export function isCircleInviteCode(code: string) {
  return /^c-[a-z0-9]+-[a-z0-9]+$/i.test(String(code || '').trim());
}

export function isPulseLinkCode(code: string) {
  return /^pl-[a-f0-9]+$/i.test(String(code || '').trim());
}

/** Shareable Pulse link — message without Circle or an intro. */
export function pulseLinkShareMessage(code: string) {
  const deep = appJoinUrl(code);
  return `Message me on Circle. No intro needed.\n\n${APP_STORE_URL}\n\nAlready have the app? Open:\n${deep}`;
}

/** Personal app invite — App Store + deep link so you land on their Known. */
export function referralShareMessage(referralCode: string, inviteeFirstName?: string) {
  const who = inviteeFirstName ? `${inviteeFirstName}, j` : 'J';
  const code = String(referralCode || '').trim();
  const deep = code ? appJoinUrl(code) : '';
  return [
    `${who}oin me on Circle.`,
    '',
    'The world is more connected than you know.',
    '',
    APP_STORE_URL,
    deep ? `\nAlready have the app? Open:\n${deep}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Clean download invite (no personal attribution). */
export function downloadShareMessage(inviteeFirstName?: string) {
  const who = inviteeFirstName ? `${inviteeFirstName}, j` : 'J';
  return `${who}oin me on Circle.\n\nThe world is more connected than you know.\n\n${APP_STORE_URL}`;
}

/** @deprecated Use referralShareMessage when you have a code. */
export function inviteShareMessage(code: string, inviteeFirstName?: string) {
  if (isReferralCode(code)) return referralShareMessage(code, inviteeFirstName);
  return downloadShareMessage(inviteeFirstName);
}
