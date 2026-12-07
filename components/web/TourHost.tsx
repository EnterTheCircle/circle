import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TOUR_STEPS, TourOverlay, WelcomeOverlay } from '@/components/web/CircleGuide';
import { Colors } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { findSuryaPerson } from '@/lib/founder';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

/** Tab hrefs — avoid `/` which hits app/index Redirect and can re-enqueue forever. */
function tourHref(route: string): string {
  if (route === '/') return '/(tabs)';
  if (route === '/discover') return '/(tabs)/discover';
  if (route === '/introductions') return '/(tabs)/introductions';
  if (route === '/profile') return '/(tabs)/profile';
  return route;
}

function onCircleHome(pathname: string) {
  return (
    pathname === '/' ||
    pathname === '/index' ||
    pathname.endsWith('/(tabs)') ||
    pathname.endsWith('/(tabs)/index') ||
    (!pathname.includes('discover') &&
      !pathname.includes('introductions') &&
      !pathname.includes('profile') &&
      !pathname.includes('connect') &&
      (pathname === '/' || pathname.endsWith('/index')))
  );
}

/** Card sits above the tab bar and navigates to the step’s tab — never full-screen. */
export function TourHost() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const narrow = useIsNarrowWeb();
  const mobile = Platform.OS !== 'web' || narrow;
  const { tourMode, tourStep, profile, startTour, dismissTour, setTourStep, networkFirst } =
    useApp();
  const step = TOUR_STEPS[tourStep] || TOUR_STEPS[0];
  const navigatedFor = useRef<string | null>(null);
  const surya = useMemo(() => findSuryaPerson(networkFirst), [networkFirst]);

  useEffect(() => {
    if (tourMode !== 'tour') {
      navigatedFor.current = null;
      return;
    }
    const focusKey = step.focus === 'surya' ? surya?.id || 'pending' : 'none';
    const key = `${tourStep}:${step.route}:${step.tab}:${focusKey}`;
    if (navigatedFor.current === key) return;
    navigatedFor.current = key;

    if (step.focus === 'surya') {
      if (!surya?.id) {
        // Network may still be loading — land on Circle home until Surya resolves.
        if (!onCircleHome(pathname)) {
          router.replace('/(tabs)' as '/');
        }
        return;
      }
      router.replace({ pathname: '/(tabs)', params: { focus: surya.id } } as never);
      return;
    }

    const href = tourHref(step.route);
    if (href === '/(tabs)') {
      if (!onCircleHome(pathname)) {
        router.replace('/(tabs)' as '/');
      }
      return;
    }
    router.replace(href as '/');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourMode, tourStep, step.route, step.tab, step.focus, surya?.id]);

  if (tourMode === 'welcome') {
    const name = profile.name?.trim().split(/\s+/)[0] || 'there';
    return (
      <WelcomeOverlay
        name={name}
        onTour={startTour}
        onSkip={dismissTour}
      />
    );
  }

  if (tourMode !== 'tour') return null;

  // Sit just above the floating tab bar so the active tab stays in view.
  const tabClearance = mobile
    ? Math.max(insets.bottom, 10) + (Platform.OS === 'web' ? 92 : 108)
    : 28;

  return (
    <View style={styles.layer} pointerEvents="box-none">
      <View
        style={[
          styles.anchor,
          mobile
            ? [
                styles.anchorMobile,
                {
                  bottom: tabClearance,
                  width: Math.min(width - 24, 400),
                },
              ]
            : styles.anchorDesktop,
        ]}
        pointerEvents="auto"
      >
        {mobile ? null : <View style={styles.arrow} />}
        <TourOverlay
          step={tourStep}
          onBack={() => setTourStep(Math.max(0, tourStep - 1))}
          onNext={() => setTourStep(Math.min(TOUR_STEPS.length - 1, tourStep + 1))}
          onClose={dismissTour}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 100,
  },
  anchor: {
    position: 'absolute',
  },
  anchorDesktop: {
    left: 276,
    bottom: 36,
    width: 380,
  },
  anchorMobile: {
    left: 12,
    right: 12,
    alignSelf: 'center',
  },
  arrow: {
    position: 'absolute',
    left: -7,
    top: 28,
    width: 14,
    height: 14,
    backgroundColor: Colors.bgElevated,
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(196,165,116,0.4)',
    transform: [{ rotate: '45deg' }],
  },
});
