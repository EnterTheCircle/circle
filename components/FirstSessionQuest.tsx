import React, { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

const QUEST_DONE_KEY = 'circle.quest.firstSession.v1';
const QUEST_SHARED_KEY = 'circle.quest.sharedInvite.v1';
const NATIVE = Platform.OS !== 'web';

type QuestId = 'known' | 'share' | 'circle';

/**
 * First-session checklist on Orbit. Separate from CircleQuickGuide.
 * Hides for good once the user has a Circle connection.
 */
export function FirstSessionQuest() {
  const router = useRouter();
  const { knownPeople, networkFirst } = useApp();
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [shared, setShared] = useState(false);
  const [pulse] = useState(() => new Animated.Value(1));

  const hasKnown = knownPeople.length > 0;
  const hasCircle = networkFirst.length > 0;
  const active: QuestId | null = !hasKnown ? 'known' : !shared ? 'share' : !hasCircle ? 'circle' : null;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [done, sharedFlag] = await Promise.all([
        AsyncStorage.getItem(QUEST_DONE_KEY),
        AsyncStorage.getItem(QUEST_SHARED_KEY),
      ]);
      if (cancelled) return;
      setDismissed(done === 'done');
      setShared(sharedFlag === '1');
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (hasCircle && ready && !dismissed) {
    setDismissed(true);
  }

  useEffect(() => {
    if (!hasCircle) return;
    void AsyncStorage.setItem(QUEST_DONE_KEY, 'done');
  }, [hasCircle]);

  useEffect(() => {
    if (!active) {
      pulse.stopAnimation();
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.03,
          duration: 700,
          useNativeDriver: NATIVE,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: NATIVE,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const markShared = () => {
    setShared(true);
    void AsyncStorage.setItem(QUEST_SHARED_KEY, '1');
  };

  const openCircleCode = () => {
    markShared();
    router.push('/connect-qr');
  };

  if (!ready || dismissed || hasCircle) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>First steps</Text>
      <Text style={styles.title}>Build your circle</Text>
      <QuestRow
        done={hasKnown}
        active={active === 'known'}
        pulse={pulse}
        label="Add your first Known"
        hint="Save someone you already know"
        onPress={() => router.push('/connect')}
      />
      <QuestRow
        done={shared}
        active={active === 'share'}
        pulse={pulse}
        label="Share your Circle code"
        hint="They can scan it or type it in Circle"
        onPress={openCircleCode}
      />
      <QuestRow
        done={hasCircle}
        active={active === 'circle'}
        pulse={pulse}
        label="Get your first mutual Circle connection"
        hint="When you both add each other, Circle lands"
        onPress={() => router.push('/connect-qr')}
      />
    </View>
  );
}

function QuestRow({
  done,
  active,
  pulse,
  label,
  hint,
  onPress,
}: {
  done: boolean;
  active: boolean;
  pulse: Animated.Value;
  label: string;
  hint: string;
  onPress: () => void;
}) {
  const body = (
    <Pressable
      onPress={done ? undefined : onPress}
      disabled={done}
      style={({ pressed }) => [
        styles.row,
        active && styles.rowActive,
        pressed && !done && { opacity: 0.88 },
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: done, selected: active }}
    >
      <View style={[styles.check, done && styles.checkOn, active && styles.checkActive]}>
        {done ? <Ionicons name="checkmark" size={12} color={Colors.bg} /> : null}
      </View>
      <View style={styles.copy}>
        <Text style={[styles.label, done && styles.labelDone]}>{label}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      {!done ? <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} /> : null}
    </Pressable>
  );

  if (!active) return body;
  return <Animated.View style={{ transform: [{ scale: pulse }] }}>{body}</Animated.View>;
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 4,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.45)',
    backgroundColor: 'rgba(28,25,22,0.96)',
  },
  kicker: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {
    color: Colors.text,
    fontWeight: '800',
    fontSize: 16,
    marginTop: 2,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: Radii.md,
    marginBottom: 4,
  },
  rowActive: {
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.55)',
    backgroundColor: 'rgba(214,180,119,0.16)',
  },
  check: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.4,
    borderColor: 'rgba(244,240,232,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  checkActive: {
    borderColor: Colors.accent,
  },
  copy: { flex: 1, minWidth: 0 },
  label: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  labelDone: {
    color: Colors.textMuted,
    textDecorationLine: 'line-through',
  },
  hint: {
    color: Colors.textSecondary,
    fontSize: 11,
    marginTop: 1,
  },
});
