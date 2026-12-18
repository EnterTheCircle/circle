import { ImageSourcePropType } from 'react-native';

/**
 * Generic unisex silhouette — not the brand logo, not a stock photo, not initials.
 * Used whenever a profile has no real uploaded picture.
 */
const NEUTRAL_PLACEHOLDER = require('../assets/images/avatars/placeholder.png');

/** Stored value for “no real photo” (also matches empty server profiles). */
export const PLACEHOLDER_PHOTO = '';

/**
 * Legacy random portrait tokens (`local:1`…`local:8`, dicebear, randomuser)
 * resolve to the same neutral silhouette. Do not assign new random portraits.
 */
export function defaultAvatar(_seed?: string) {
  return PLACEHOLDER_PHOTO;
}

export function isGeneratedPhoto(photo?: string | null) {
  if (!photo) return true;
  if (photo === PLACEHOLDER_PHOTO) return true;
  if (photo === 'local:mark' || photo === 'local:founder' || photo === 'local:placeholder') {
    return true;
  }
  if (photo.startsWith('local:')) return true;
  if (photo.includes('dicebear.com')) return true;
  if (photo.includes('randomuser.me')) return true;
  return false;
}

/** Photo other phones can load — https or a data URL. file:// only exists on one device. */
export function isShareablePhoto(photo?: string | null) {
  if (!photo || isGeneratedPhoto(photo)) return false;
  return photo.startsWith('data:image') || /^https?:\/\//i.test(photo);
}

function isLocalFilePhoto(photo: string) {
  return (
    photo.startsWith('file:') ||
    photo.startsWith('ph:') ||
    photo.startsWith('content:') ||
    photo.startsWith('assets-library:')
  );
}

/** True for a user-uploaded picture we can show on this device. */
export function hasRealPhoto(photo?: string | null) {
  if (!photo || isGeneratedPhoto(photo)) return false;
  return isShareablePhoto(photo) || isLocalFilePhoto(photo);
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Turn a local file URI into a data URL so Circle can store and send it to peers. */
export async function toShareablePhoto(photo?: string | null): Promise<string | null> {
  if (!photo || isGeneratedPhoto(photo)) return null;
  if (isShareablePhoto(photo)) return photo;
  if (!isLocalFilePhoto(photo)) return null;
  try {
    const res = await fetch(photo);
    const blob = await res.blob();
    const data = await blobToDataUrl(blob);
    return isShareablePhoto(data) ? data : null;
  } catch {
    return null;
  }
}

/** Legacy uploads could be multi-MB data URLs; decoding many of those at once can exhaust memory. */
const MAX_RENDER_DATA_URL_CHARS = 2_500_000;

export function avatarSource(photo?: string | null): ImageSourcePropType {
  if (hasRealPhoto(photo) && !(photo!.startsWith('data:') && photo!.length > MAX_RENDER_DATA_URL_CHARS)) {
    return { uri: photo as string };
  }
  return NEUTRAL_PLACEHOLDER;
}
