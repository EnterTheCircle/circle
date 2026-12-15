import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '@/constants/theme';

/**
 * Near-black canvas + restrained champagne nebula (mockup atmosphere).
 * Gold is atmospheric only — never a brown wash across the whole screen.
 */
export function PremiumBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: Colors.bg }]} />
      {/* Soft top champagne veil */}
      <LinearGradient
        colors={['rgba(214,180,119,0.1)', 'rgba(214,180,119,0.02)', 'transparent']}
        locations={[0, 0.28, 0.55]}
        style={StyleSheet.absoluteFill}
      />
      {/* Diagonal gold streak */}
      <LinearGradient
        colors={['transparent', 'rgba(214,180,119,0.12)', 'transparent']}
        start={{ x: 0.0, y: 0.12 }}
        end={{ x: 1, y: 0.78 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Lower-right flare (matches mockup legend crop) */}
      <LinearGradient
        colors={['transparent', 'rgba(196,160,95,0.14)', 'transparent']}
        start={{ x: 0.55, y: 0.45 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Bottom vignette into tab bar */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.45)']}
        locations={[0.75, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
