import React, { useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { avatarSource, hasRealPhoto } from '@/lib/avatars';
import { ORBIT_LAYER_RING, OrbitLayerTone } from '@/lib/orbitVisual';

/**
 * Same face treatment as NetworkGlobe orbit nodes:
 * real photo when uploaded; otherwise a generic unisex silhouette (not brand logo).
 */
export function OrbitAvatar({
  photo,
  size = 48,
  tone = 'circle',
  hidden = false,
  hot = false,
}: {
  photo?: string;
  size?: number;
  tone?: OrbitLayerTone;
  hidden?: boolean;
  hot?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const isKnown = tone === 'known';
  const ringColor = hot
    ? Colors.accent
    : isKnown
      ? ORBIT_LAYER_RING.known
      : ORBIT_LAYER_RING.circle;
  const real = hasRealPhoto(photo) && !failed && !hidden;

  return (
    <View
      style={[
        styles.node,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: hidden ? 'rgba(226,232,240,0.55)' : ringColor,
          borderWidth: hot ? 2.4 : 2,
          ...(isKnown && !hidden
            ? { borderStyle: 'dashed' as const }
            : Platform.OS === 'web' && isKnown
              ? { borderStyle: 'dashed' as const }
              : null),
          backgroundColor: hidden
            ? '#1E1E2A'
            : isKnown
              ? 'rgba(18, 16, 14, 0.92)'
              : '#2A2622',
          shadowColor: hot ? Colors.accent : ringColor,
          shadowOpacity: hot ? 0.75 : isKnown ? 0.08 : 0.22,
          shadowRadius: hot ? 12 : 6,
          shadowOffset: { width: 0, height: 0 },
        },
      ]}
    >
      {hidden ? (
        <Text style={[styles.ghostMark, { fontSize: Math.max(14, size * 0.4) }]}>?</Text>
      ) : (
        <>
          <Image
            source={avatarSource(real ? photo : undefined)}
            style={[styles.photo, isKnown && styles.photoKnown]}
            onError={() => setFailed(true)}
          />
          {isKnown ? <View pointerEvents="none" style={styles.knownShade} /> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  node: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
  },
  photoKnown: {
    opacity: 0.45,
  },
  knownShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 8, 6, 0.55)',
    borderRadius: 999,
  },
  ghostMark: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
});
