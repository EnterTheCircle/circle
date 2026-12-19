import { Stack, useRouter } from 'expo-router';
import { useFonts } from 'expo-font';
import {
  PlayfairDisplay_400Regular,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
} from '@expo-google-fonts/playfair-display';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  CormorantGaramond_500Medium,
  CormorantGaramond_600SemiBold,
} from '@expo-google-fonts/cormorant-garamond';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, memo } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppState, Platform, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@/context/AppContext';
import { BackArrow, Toast } from '@/components/ui';
import { WebSidebar } from '@/components/web/WebSidebar';
import { TourHost } from '@/components/web/TourHost';
import { Colors, Fonts } from '@/constants/theme';
import { useIsNarrowWeb } from '@/lib/useWebLayout';
import { subscribeIntroNotificationTaps } from '@/lib/introNotifications';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

function ToastHost() {
  const { toast } = useApp();
  if (!toast) return null;
  return (
    <Toast
      key={toast.key}
      message={toast.message}
      tone={toast.tone}
      leaving={!!toast.leaving}
    />
  );
}

function SplashController({ fontsReady }: { fontsReady: boolean }) {
  const { onboardingReady } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (onboardingReady && fontsReady) SplashScreen.hideAsync();
  }, [onboardingReady, fontsReady]);
  useEffect(() => {
    if (!onboardingReady) return;
    return subscribeIntroNotificationTaps((url) => {
      // Banner deep-links may be /pulse/… or legacy /note/…
      if (url.startsWith('/pulse/') || url.startsWith('/note/')) {
        try {
          const parsed = new URL(url, 'https://circle.local');
          const parts = parsed.pathname.split('/').filter(Boolean);
          const noteId = parts[1] || 'new';
          const peerId = parsed.searchParams.get('peerId') || undefined;
          const introId = parsed.searchParams.get('introId') || undefined;
          router.push({
            pathname: '/pulse/[id]',
            params: {
              id: noteId,
              ...(peerId ? { peerId } : {}),
              ...(introId ? { introId } : {}),
            },
          } as never);
          return;
        } catch {
          /* fall through */
        }
      }
      if (url === '/introductions') {
        router.push('/(tabs)/introductions');
        return;
      }
      router.push(url as never);
    });
  }, [router, onboardingReady]);
  return null;
}

/** Memoized so toast/profile/orbit ticks don't thrash Stack.Protected. */
const AppStack = memo(function AppStack({
  hasSignedUp,
  hasCompletedHowTo,
}: {
  hasSignedUp: boolean;
  hasCompletedHowTo: boolean;
}) {
  const router = useRouter();
  // Note: avoid Stack.Protected — toggling guards rewrites the nav tree and was
  // feeding a RoutingQueue max-update-depth loop with Index redirects.
  void hasSignedUp;
  void hasCompletedHowTo;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.bg },
        headerTintColor: Colors.text,
        headerTitleStyle: {
          color: Colors.text,
          fontFamily: Fonts.sansSemi,
          fontSize: 17,
        },
        headerShadowVisible: false,
        headerBackTitle: '',
        headerBackVisible: false,
        headerBackButtonMenuEnabled: false,
        // Replace system grey back control with our champagne-ring chevron.
        headerLeft: ({ canGoBack }) =>
          canGoBack ? (
            <BackArrow
              onPress={() => router.back()}
              style={{ marginLeft: Platform.OS === 'ios' ? 4 : 0 }}
            />
          ) : null,
        // iOS 26 wraps headerLeft in Liquid Glass. Hide that shared fill so
        // only the champagne ring shows on every stack screen.
        unstable_headerLeftItems: ({ canGoBack }) =>
          canGoBack
            ? [
                {
                  type: 'custom' as const,
                  hidesSharedBackground: true,
                  element: (
                    <BackArrow
                      onPress={() => router.back()}
                      style={{ marginLeft: Platform.OS === 'ios' ? 4 : 0 }}
                    />
                  ),
                },
              ]
            : [],
        contentStyle: { backgroundColor: Colors.bg },
        // Avoid RN Web default light gray card flash over the dark UI
        animation: 'fade' as const,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="about" options={{ headerShown: false }} />
      <Stack.Screen name="join/[code]" options={{ headerShown: false }} />
      <Stack.Screen name="signup" options={{ headerShown: false }} />
      <Stack.Screen name="how-to" options={{ headerShown: false }} />
      <Stack.Screen name="setup-profile" options={{ headerShown: false }} />
      <Stack.Screen name="layers-intro" options={{ headerShown: false }} />
      <Stack.Screen
        name="walkthrough"
        options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }}
      />
      <Stack.Screen
        name="(tabs)"
        options={{ headerShown: false, title: 'Circle' }}
      />
      <Stack.Screen name="connect" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen
        name="connect-contacts"
        options={{ presentation: 'modal', headerShown: false }}
      />
      <Stack.Screen
        name="notifications"
        options={{ title: 'Updates', headerBackVisible: false }}
      />
      <Stack.Screen
        name="saved"
        options={{ title: 'Saved', headerBackVisible: false }}
      />
      <Stack.Screen
        name="person/[id]"
        options={{ title: 'Profile', headerBackVisible: false }}
      />
      <Stack.Screen
        name="pulse/[id]"
        options={{ title: '', headerShown: false, headerBackVisible: false }}
      />
      <Stack.Screen name="note/[id]" options={{ headerShown: false }} />
      <Stack.Screen
        name="connect-link"
        options={{ presentation: 'modal', headerShown: false }}
      />
      <Stack.Screen
        name="connect-tap"
        options={{ presentation: 'modal', headerShown: false }}
      />
      <Stack.Screen
        name="connect-phrase"
        options={{ presentation: 'modal', headerShown: false }}
      />
      <Stack.Screen
        name="connect-qr"
        options={{ presentation: 'modal', headerShown: false }}
      />
      <Stack.Screen
        name="connect-success"
        options={{ presentation: 'modal', headerShown: false }}
      />
      <Stack.Screen
        name="edit-profile"
        options={{ title: 'Edit Profile', presentation: 'modal', headerBackVisible: false }}
      />
      <Stack.Screen
        name="notification-settings"
        options={{ title: 'Notifications', headerBackVisible: false }}
      />
      <Stack.Screen
        name="privacy-settings"
        options={{ title: 'Privacy', headerBackVisible: false }}
      />
      <Stack.Screen
        name="privacy"
        options={{ title: 'Privacy Policy', headerBackVisible: false }}
      />
      <Stack.Screen
        name="terms"
        options={{ title: 'Terms of Use', headerBackVisible: false }}
      />
      <Stack.Screen
        name="report-bug"
        options={{ title: 'Report a bug', headerBackVisible: false }}
      />
      <Stack.Screen
        name="open-to-topics"
        options={{ title: 'Your Pulse topics', headerBackVisible: false }}
      />
      <Stack.Screen
        name="pulse-held"
        options={{ title: 'Held for you', headerBackVisible: false }}
      />
      <Stack.Screen name="stats" options={{ headerShown: false }} />
    </Stack>
  );
});

/** TestFlight keeps the previous JS until a second cold start unless we reload. */
function OtaReload() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cancelled = false;
    const apply = async () => {
      try {
        const Updates = await import('expo-updates');
        if (!Updates.isEnabled) return;
        const check = await Updates.checkForUpdateAsync();
        if (cancelled || !check.isAvailable) return;
        await Updates.fetchUpdateAsync();
        if (cancelled) return;
        await Updates.reloadAsync();
      } catch {
        // Expo Go / offline — keep running the current bundle.
      }
    };
    void apply();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void apply();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);
  return null;
}

function VisitTracker() {
  const { onboardingReady } = useApp();
  useEffect(() => {
    if (!onboardingReady) return;
    let path = '/';
    try {
      if (typeof window !== 'undefined') path = window.location.pathname || '/';
    } catch {
      path = '/';
    }
    void import('@/lib/analytics').then((m) => m.trackPageVisit(path));
  }, [onboardingReady]);
  return null;
}

function RootNavigator() {
  const {
    onboardingReady,
    hasSignedUp,
    hasCompletedHowTo,
    hasCompletedProfileSetup,
  } = useApp();
  const narrowWeb = useIsNarrowWeb();

  if (!onboardingReady) {
    return <View style={{ flex: 1, backgroundColor: Colors.bg }} />;
  }

  const inApp = hasSignedUp && hasCompletedHowTo && hasCompletedProfileSetup;

  // Desktop web only — phones get bottom tabs instead of the 260px rail.
  const showSidebar = Platform.OS === 'web' && !narrowWeb && inApp;

  if (showSidebar) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: Colors.bg }}>
        <WebSidebar />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppStack hasSignedUp={hasSignedUp} hasCompletedHowTo={hasCompletedHowTo} />
        </View>
        <TourHost />
      </View>
    );
  }

  // Native + phone web: stack + floating tour overlays.
  return (
    <View style={{ flex: 1, backgroundColor: Colors.bg }}>
      <AppStack hasSignedUp={hasSignedUp} hasCompletedHowTo={hasCompletedHowTo} />
      {inApp ? <TourHost /> : null}
    </View>
  );
}

export default function RootLayout() {
  // Load icon fonts in the background — never block the whole app on web.
  // Never block the whole tree on fonts — a stuck load left a blank screen.
  const [fontsReady] = useFonts({
    ...Ionicons.font,
    PlayfairDisplay_400Regular,
    PlayfairDisplay_600SemiBold,
    PlayfairDisplay_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    CormorantGaramond_500Medium,
    CormorantGaramond_600SemiBold,
  });

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <AppProvider>
          <View style={{ flex: 1, backgroundColor: Colors.bg }}>
            <StatusBar style="light" />
            <SplashController fontsReady={fontsReady || Platform.OS === 'web'} />
            <OtaReload />
            <VisitTracker />
            <RootNavigator />
            <ToastHost />
          </View>
        </AppProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}
