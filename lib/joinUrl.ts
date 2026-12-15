/**
 * Join / download URLs.
 * - App download: App Store listing
 * - Personal referral: mycircle://join/ref-… → soft-adds inviter onto joiner’s Known
 * - Circle proof QR/link: mycircle://join/c-… (separate; burns after use)
 */

/** App Store listing (ASC app id 6843691614). */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6843691614';

/** Public HTTPS legal pages (App Store Connect + web). */
export const PRIVACY_POLICY_URL = 'https://circle-api-uk0t.onrender.com/privacy';
export const TERMS_OF_USE_URL = 'https://circle-api-uk0t.onrender.com/terms';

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
