import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import { toShareablePhoto } from '@/lib/avatars';

/** Output avatar edge in px — enough for the largest (168pt @3x ≈ 504px) avatar. */
const AVATAR_PX = 512;
/** Decode cap — huge camera / panorama files are downsampled while decoding, never loaded full size. */
const DECODE_MAX_PX = 1600;
/** Final data URL budget; it rides along in every network payload that shows this person. */
const MAX_DATA_URL_CHARS = 350_000;
const MAX_SOURCE_BYTES = 40 * 1024 * 1024;
const MIN_SOURCE_PX = 96;
const MAX_ASPECT = 4;

type PhotoErrorHandler = (message: string) => void;

/**
 * Pick a profile photo with the system photo picker, then center-crop it to a
 * small square JPEG data URL suitable for Avatar + profile.photo.
 * iOS 14+ and modern Android show the limited picker, so the user chooses
 * the photos they want.
 */
export async function pickProfilePhoto(onError?: PhotoErrorHandler): Promise<string | null> {
  const fail = (message: string) => {
    onError?.(message);
    return null;
  };
  try {
    if (Platform.OS === 'web') {
      return await pickWebFile(fail);
    }

    // allowsEditing stays off so iOS uses the limited photo picker. legacy stays
    // off so Android uses its system picker.
    const canResize = !!requireOptionalNativeModule('ExpoImageManipulator');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: canResize ? 1 : 0.35,
      base64: !canResize,
      legacy: false,
    });

    if (result.canceled || !result.assets?.[0]) return null;
    const asset = result.assets[0];
    if (asset.type && asset.type !== 'image') return fail('Pick a photo, not a video.');
    if (asset.fileSize && asset.fileSize > MAX_SOURCE_BYTES) {
      return fail('That photo is too large. Try a different one.');
    }
    const { width, height } = asset;
    if (width && height) {
      if (Math.min(width, height) < MIN_SOURCE_PX) return fail('That photo is too small.');
      if (Math.max(width, height) / Math.min(width, height) > MAX_ASPECT) {
        return fail('Pick a regular photo, not a panorama or screenshot strip.');
      }
    }

    let photo: string | null;
    if (canResize) {
      photo = await squareJpeg(asset.uri, width, height);
    } else if (asset.base64) {
      // Older binaries without the manipulator: only accept already-small images.
      const mime = /^image\/(jpeg|png|webp)$/.test(asset.mimeType || '') ? asset.mimeType : 'image/jpeg';
      photo = `data:${mime};base64,${asset.base64}`;
    } else {
      photo = await toShareablePhoto(asset.uri);
    }
    if (!photo) return fail('Couldn’t read that photo. Try another.');
    if (photo.length > MAX_DATA_URL_CHARS) {
      return fail('That photo is too large. Try a different one.');
    }
    return photo;
  } catch {
    return fail('Couldn’t open that photo. Try another.');
  }
}

async function squareJpeg(uri: string, width?: number, height?: number): Promise<string | null> {
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const ctx = ImageManipulator.manipulate(uri, { maxWidth: DECODE_MAX_PX, maxHeight: DECODE_MAX_PX });
  const decoded = await ctx.renderAsync();
  const w = decoded.width || width || 0;
  const h = decoded.height || height || 0;
  const side = Math.min(w, h);
  if (side > 0) {
    ctx.crop({
      originX: Math.floor((w - side) / 2),
      originY: Math.floor((h - side) / 2),
      width: side,
      height: side,
    });
  }
  ctx.resize({ width: Math.min(AVATAR_PX, side || AVATAR_PX), height: null });
  const image = await ctx.renderAsync();
  for (const compress of [0.72, 0.5, 0.35]) {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
    if (!saved.base64) continue;
    const url = `data:image/jpeg;base64,${saved.base64}`;
    if (url.length <= MAX_DATA_URL_CHARS) return url;
  }
  return null;
}

function pickWebFile(fail: (message: string) => null): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        resolve(fail('Use a JPEG, PNG, or WebP photo.'));
        return;
      }
      if (file.size > MAX_DATA_URL_CHARS * 0.7) {
        resolve(fail('That photo is too large. Try a different one.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}
