import { useEffect } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors } from '@/constants/theme';

/**
 * Retired: three-step "How it works" (Orbit / Known / Intros).
 * Keep the route so old deep links / builds don't crash — bounce into Index routing
 * (setup-profile → layers-intro → tabs).
 */
export default function HowToRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/');
  }, [router]);
  return <View style={{ flex: 1, backgroundColor: Colors.bg }} />;
}
