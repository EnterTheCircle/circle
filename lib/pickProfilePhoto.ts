import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { toShareablePhoto } from '@/lib/avatars';

/**
 * Pick a profile photo with the system photo picker.
 * iOS 14+ and modern Android show the limited picker, so the user chooses
 * the photos they want. Returns a data URL suitable for Avatar + profile.photo.
 */
export async function pickProfilePhoto(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return pickWebFile();
  }

  // Launch the picker directly. allowsEditing stays off so iOS uses the
  // limited photo picker. legacy stays off so Android uses its system picker.
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.45,
    base64: true,
    legacy: false,
  });

  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  if (asset.base64) {
    const mime = asset.mimeType || 'image/jpeg';
    return `data:${mime};base64,${asset.base64}`;
  }
  return toShareablePhoto(asset.uri);
}

function pickWebFile(): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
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
