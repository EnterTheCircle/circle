import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '@/context/AppContext';
import { Colors } from '@/constants/theme';

/**
 * Send `/` to the right place once — do not use <Redirect />, which can
 * re-enqueue navigation every render and blow the RoutingQueue.
 */
export default function Index() {
  const {
    onboardingReady,
    hasSignedUp,
    hasCompletedProfileSetup,
    hasSeenLayersIntro,
  } = useApp();
  const router = useRouter();
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (!onboardingReady) return;
    let cancelled = false;
    (async () => {
      const { takePendingJoin } = await import('@/lib/pendingJoin');
      const pending = hasSignedUp ? await takePendingJoin() : null;
      if (cancelled) return;
      // How-it-works retired — setup → layers intro → tabs.
      const target = !hasSignedUp
        ? '/signup'
        : pending
          ? `/join/${encodeURIComponent(pending)}`
          : !hasCompletedProfileSetup
            ? '/setup-profile'
            : !hasSeenLayersIntro
              ? '/layers-intro'
              : '/(tabs)';
      if (sent.current === target) return;
      sent.current = target;
      router.replace(target as '/');
    })();
    return () => {
      cancelled = true;
    };
    // Omit router from deps — Expo Router may change its identity each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboardingReady, hasSignedUp, hasCompletedProfileSetup, hasSeenLayersIntro]);

  return <View style={{ flex: 1, backgroundColor: Colors.bg }} />;
}
