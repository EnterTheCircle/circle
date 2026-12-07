import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Person,
  channelLabel,
  discoverPool,
  enrichPerson,
  getPerson,
  isConfidential,
  isGhostToSecond,
  openPreferredChannel,
  personBridges,
} from '@/constants/mockData';
import { ADD_COPY } from '@/constants/addCopy';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { avatarSource } from '@/lib/avatars';
import { rankDiscoverResults } from '@/lib/discoverRank';
import { useApp } from '@/context/AppContext';
import DiscoverWeb from '@/components/web/DiscoverPage';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

const DISMISS_KEY = 'circle.discover.dismissed.v1';
const FIRST_RUN_KEY = 'circle.discover.firstRunBanner.v1';

export default function DiscoverScreen() {
  const narrowWeb = useIsNarrowWeb();
  if (Platform.OS === 'web' && !narrowWeb) return <DiscoverWeb />;
  return <DiscoverNative />;
}

function bridgeFirstName(bridge: { id?: string; name: string }) {
  const mutual = bridge.id ? getPerson(bridge.id) : undefined;
  return mutual?.firstName || bridge.name.split(/\s+/)[0] || 'mutual';
}

function introLabel(bridge: { id?: string; name: string }) {
  return `Ask ${bridgeFirstName(bridge)} to introduce`;
}

function layerMeta(person: Person): { label: string; tone: 'circle' | 'known' | 'reach' } {
  if (person.degree === 1 && person.layer !== 'known') {
    return { label: ADD_COPY.circleSection.split(' — ')[0] || 'Circle', tone: 'circle' };
  }
  if (person.layer === 'known' || person.degree === 1) {
    return { label: ADD_COPY.knownLayer, tone: 'known' };
  }
  return { label: 'In reach', tone: 'reach' };
}

function DiscoverNative() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    requestIntro,
    showToast,
    profile,
    networkFirst,
    networkSecond,
  } = useApp();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [showFirstRun, setShowFirstRun] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(DISMISS_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) setDismissed(parsed);
      } catch {
        /* ignore */
      }
    });
    void AsyncStorage.getItem(FIRST_RUN_KEY).then((raw) => {
      if (raw !== '1') setShowFirstRun(true);
    });
  }, []);

  const dismissFirstRun = () => {
    setShowFirstRun(false);
    void AsyncStorage.setItem(FIRST_RUN_KEY, '1');
  };

  const reach = useMemo(
    () =>
      discoverPool()
        .map(enrichPerson)
        .filter((p) => p.discoverable !== 'hidden')
        .filter((p) => !dismissed.includes(p.id))
        .filter((p) => p.id !== 'founder'),
    [networkFirst, networkSecond, dismissed]
  );

  const results = useMemo(() => {
    const q = submitted.trim();
    if (!q) return reach.slice(0, 20);
    return rankDiscoverResults(reach, q);
  }, [submitted, reach]);

  const runSearch = () => {
    const q = query.trim();
    if (!q) return;
    setSubmitted(q);
    setQuery('');
  };

  const clearSearch = () => {
    setSubmitted('');
    setQuery('');
  };

  const askForIntro = (p: Person, bridge?: { id?: string; name?: string }) => {
    const from = profile.name.split(' ')[0] || 'You';
    const target = isGhostToSecond(p) ? 'someone' : p.name;
    requestIntro(p.id, `${from} would like an introduction to ${target}.`, bridge);
    router.push('/(tabs)/introductions');
  };

  const messageViaPreferred = async (p: Person) => {
    const from = profile.name.split(' ')[0] || 'You';
    const msg = `Hi ${p.firstName}, it's ${from} from Circle.`;
    const result = await openPreferredChannel(p, msg, {
      subject: `Hello from ${from}`,
    });
    if (result === 'opened') {
      showToast(`Opening ${channelLabel(p.contactChannel || 'mycircle')}`);
    } else if (result === 'mycircle') {
      showToast('Prefers Circle notices');
    } else {
      showToast(`${channelLabel(p.contactChannel || 'mycircle')} unavailable`);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top + 10 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={8}
    >
      <Text style={styles.title}>Discover</Text>
      <Text style={styles.lead}>People in your orbit — Circle first, then Known.</Text>

      {showFirstRun ? (
        <Pressable style={styles.firstRun} onPress={dismissFirstRun}>
          <Text style={styles.firstRunTxt}>
            Browse who’s already in reach — no cold search. Tap anyone to ask for an intro.
          </Text>
          <Text style={styles.firstRunDismiss}>Got it</Text>
        </Pressable>
      ) : null}

      <View style={styles.composer}>
        <Ionicons name="search" size={16} color={Colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search name, place, or profession"
          placeholderTextColor={Colors.textMuted}
          style={styles.composerInput}
          returnKeyType="search"
          onSubmitEditing={runSearch}
          blurOnSubmit
        />
        {submitted || query ? (
          <Pressable
            style={styles.clearBtn}
            onPress={submitted ? clearSearch : () => setQuery('')}
            hitSlop={8}
          >
            <Ionicons name="close" size={16} color={Colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable
          style={[styles.sendBtn, !query.trim() && styles.sendBtnDisabled]}
          onPress={runSearch}
          disabled={!query.trim()}
        >
          <Ionicons name="arrow-up" size={16} color={Colors.bg} />
        </Pressable>
      </View>

      <Text style={styles.context}>
        {submitted
          ? results.length === 0
            ? `No matches for “${submitted}”`
            : `${results.length} match${results.length === 1 ? '' : 'es'} · “${submitted}”`
          : results.length
            ? `${results.length} in reach`
            : 'Connect people to search them here'}
      </Text>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 100 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {results.length === 0 ? (
          <Text style={styles.empty}>No results.</Text>
        ) : (
          results.map((person, index) => {
            const bridges = personBridges(person);
            const hidden = isGhostToSecond(person) || isConfidential(person);
            const isDirect = person.degree === 1 && person.layer !== 'known';
            const layer = layerMeta(person);
            const reason =
              'matchReasons' in person &&
              Array.isArray((person as { matchReasons?: string[] }).matchReasons)
                ? (person as { matchReasons: string[] }).matchReasons[0]
                : null;
            return (
              <View
                key={person.id}
                style={[styles.row, index === results.length - 1 && styles.rowLast]}
              >
                {hidden ? (
                  <View style={styles.ghostPhoto}>
                    <Text style={styles.ghostMark}>?</Text>
                  </View>
                ) : (
                  <Image source={avatarSource(person.photo)} style={styles.photo} />
                )}
                <View style={styles.rowBody}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.name, hidden && styles.nameGhost]} numberOfLines={1}>
                      {isGhostToSecond(person)
                        ? 'Confidential'
                        : isConfidential(person)
                          ? person.profession
                          : person.name}
                    </Text>
                    <View
                      style={[
                        styles.chip,
                        layer.tone === 'circle' && styles.chipCircle,
                        layer.tone === 'known' && styles.chipKnown,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipTxt,
                          layer.tone === 'circle' && styles.chipTxtCircle,
                          layer.tone === 'known' && styles.chipTxtKnown,
                        ]}
                      >
                        {layer.label}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>
                    {hidden
                      ? `Via ${bridges.map((b) => bridgeFirstName(b)).join(', ') || 'mutual'}`
                      : `${
                          person.showProfession === false ? 'Profession hidden' : person.profession
                        }${person.location ? ` · ${person.location}` : ''}`}
                  </Text>
                  {reason ? (
                    <Text style={styles.why} numberOfLines={1}>
                      {reason}
                    </Text>
                  ) : null}
                  {isDirect ? (
                    <Pressable
                      style={[styles.cta, styles.ctaDirect]}
                      onPress={() => void messageViaPreferred(person)}
                    >
                      <Text style={styles.ctaTxt}>Message</Text>
                    </Pressable>
                  ) : bridges.length > 0 ? (
                    bridges.map((bridge) => (
                      <Pressable
                        key={`${person.id}-${bridge.id || bridge.name}`}
                        style={[styles.cta, styles.ctaIntro]}
                        onPress={() => askForIntro(person, bridge)}
                      >
                        <Text style={[styles.ctaTxt, styles.ctaTxtIntro]}>
                          {introLabel(bridge)}
                        </Text>
                      </Pressable>
                    ))
                  ) : (
                    <Pressable
                      style={[styles.cta, styles.ctaIntro]}
                      onPress={() => askForIntro(person)}
                    >
                      <Text style={[styles.ctaTxt, styles.ctaTxtIntro]}>Ask to introduce</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: Spacing.lg,
  },
  title: {
    ...Typography.hero,
    marginBottom: 4,
  },
  lead: {
    ...Typography.bodySm,
    marginBottom: 18,
  },
  firstRun: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  firstRunTxt: {
    flex: 1,
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  firstRunDismiss: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
  },
  composerInput: {
    flex: 1,
    color: Colors.text,
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0.15,
    paddingVertical: 10,
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.35,
  },
  context: {
    ...Typography.caption,
    marginTop: 16,
    marginBottom: 4,
  },
  empty: {
    ...Typography.bodySm,
    marginTop: 36,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  photo: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.bgElevated,
  },
  ghostPhoto: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.bgElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostMark: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansBold,
    fontSize: 16,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flex: 1,
    minWidth: 0,
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.15,
  },
  nameGhost: { color: Colors.textSecondary, fontStyle: 'italic' },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.full,
    backgroundColor: Colors.bgElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  chipCircle: {
    backgroundColor: Colors.accentSoft,
    borderColor: 'rgba(196,165,116,0.4)',
  },
  chipKnown: {
    backgroundColor: 'rgba(126,184,201,0.12)',
    borderColor: 'rgba(126,184,201,0.35)',
  },
  chipTxt: {
    ...Typography.caption,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  chipTxtCircle: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
  },
  chipTxtKnown: {
    color: Colors.cyan,
    fontFamily: Fonts.sansSemi,
  },
  meta: {
    ...Typography.meta,
    color: Colors.textSecondary,
  },
  why: {
    color: Colors.accent,
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
  },
  cta: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radii.full,
  },
  ctaDirect: {
    backgroundColor: Colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(196,165,116,0.45)',
  },
  ctaIntro: {
    backgroundColor: 'transparent',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
  },
  ctaTxt: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
    letterSpacing: 0.15,
  },
  ctaTxtIntro: {
    color: Colors.textSecondary,
  },
});
