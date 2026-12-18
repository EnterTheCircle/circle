import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Glyph } from '@/components/Glyph';
import { NetworkGlobe, RING_ZOOM, stepRingZoom } from '@/components/NetworkGlobe';
import { Avatar, PrimaryButton } from '@/components/ui';
import { IntroByPicker } from '@/components/IntroByPicker';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import {
  activeCircle,
  reachThroughCircle,
  isConfidential,
  Person,
  enrichPerson,
  initialsFromName,
  isGhostToSecond,
  personSkills,
  personSocialInterests,
} from '@/constants/mockData';
import { Colors, Radii } from '@/constants/theme';
import { personWorkLine } from '@/lib/profileDisplay';
import { useApp } from '@/context/AppContext';
import {
  allowsIntroRequests,
  allowsMakingIntros,
  askIntroToMessageTip,
  canMessagePerson,
  canRequestIntroTo,
  eligibleIntroBridges,
  pendingIntroAsk,
  pendingIntroAskMessage,
  shouldShowAskIntro,
} from '@/lib/introGate';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

export default function CircleWeb() {
  const router = useRouter();
  const { width: viewportW } = useWindowDimensions();
  const narrow = useIsNarrowWeb();
  const {
    attentionCount,
    isSaved,
    rememberPerson,
    requestIntro,
    profile,
    demoMode,
    isAppFounder,
    networkFirst,
    networkSecond,
    refreshNetwork,
    intros,
    notes,
    showToast,
  } = useApp();
  const [zoom, setZoom] = useState(RING_ZOOM.reach);
  const [focusId, setFocusId] = useState('me');
  const [preview, setPreview] = useState<Person | null>(null);
  const [globeSize, setGlobeSize] = useState(() => Math.min(Math.max(viewportW - 32, 240), 720));
  const globeSizeRef = useRef(globeSize);
  const [helpOpen, setHelpOpen] = useState(false);
  const [introAsk, setIntroAsk] = useState<{
    personId: string;
    personName: string;
    bridge?: { id?: string; name?: string };
  } | null>(null);

  const handleZoomChange = useCallback((next: number) => setZoom(next), []);

  const mePerson = useMemo<Person>(() => {
    const name = profile.name?.trim() || 'You';
    const firstName = name.split(/\s+/)[0] || 'You';
    return {
      id: 'me',
      name,
      firstName,
      profession:
        [profile.profession, profile.company].filter((s) => s?.trim()).join(' · ') || 'Member',
      location: profile.location || '',
      interests: profile.interests || [],
      bio: '',
      degree: 0,
      color: '#FFFFFF',
      initials: (profile.orbitInitials || initialsFromName(name)).slice(0, 3).toUpperCase(),
      photo: profile.photo,
    };
  }, [profile]);

  const resetView = () => {
    setZoom(RING_ZOOM.reach);
    setFocusId('me');
    setPreview(null);
  };

  const onGlobeAreaLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    // Fit the available stage — no 360px floor (that locked phones at 720).
    const next = Math.floor(Math.min(width, Math.max(height - (narrow ? 72 : 56), 200)));
    const clamped = Math.max(220, Math.min(next, 720));
    // Use ref + wide threshold so layout oscillation can't max-update-depth.
    if (Math.abs(clamped - globeSizeRef.current) > 24) {
      globeSizeRef.current = clamped;
      setGlobeSize(clamped);
    }
  };

  const people = useMemo(() => {
    const first = activeCircle();
    const through = isAppFounder ? [] : reachThroughCircle();
    void demoMode;
    void networkFirst;
    void networkSecond;
    return [...first, ...through]
      .map(enrichPerson)
      .sort((a, b) => a.degree - b.degree || a.name.localeCompare(b.name));
  }, [demoMode, isAppFounder, networkFirst, networkSecond]);

  return (
    <View style={[styles.page, narrow && styles.pageNarrow]}>
      <View style={styles.topBar}>
        <View style={styles.statsWrap}>
          <View style={[styles.statsRow, narrow && styles.statsRowNarrow]}>
            <View style={styles.stat}>
              <Text style={[styles.statNum, narrow && styles.statNumNarrow]}>
                {networkFirst.length || activeCircle().length}
              </Text>
              <Text style={styles.statLbl}>Direct</Text>
            </View>
            <View style={styles.statRule} />
            <View style={styles.stat}>
              <Text style={[styles.statNum, narrow && styles.statNumNarrow]}>
                {isAppFounder ? 0 : networkSecond.length || reachThroughCircle().length}
              </Text>
              <Text style={styles.statLbl}>In reach</Text>
            </View>
            <Pressable style={[styles.help, narrow && styles.helpNarrow]} onPress={() => void refreshNetwork()}>
              <Text style={styles.helpMark}>↻</Text>
            </Pressable>
            <Pressable
              style={[styles.help, narrow && styles.helpNarrow, helpOpen && styles.helpOn]}
              onPress={() => setHelpOpen((v) => !v)}
            >
              <Text style={styles.helpMark}>?</Text>
            </Pressable>
          </View>
          {helpOpen ? (
            <View style={[styles.tip, narrow && styles.tipNarrow]}>
              <Text style={styles.tipTitle}>How to read this</Text>
              <Text style={styles.tipBody}>
                The center is you. The inner ring is people in your circle. The next ring is everyone you can meet through them. Use + and − to zoom.
              </Text>
              <Pressable onPress={() => setHelpOpen(false)} style={styles.tipBtn}>
                <Text style={styles.tipLink}>Got it</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
        <Pressable style={styles.bell} onPress={() => router.push('/notifications')}>
          <Glyph name="bell" size={26} color={Colors.text} />
          {attentionCount > 0 ? (
            <View style={styles.dot}>
              <Text style={styles.dotText}>
                {attentionCount > 9 ? '9+' : attentionCount}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View style={[styles.body, narrow && styles.bodyNarrow]}>
        <View style={[styles.globeCol, narrow && styles.globeColNarrow]} onLayout={onGlobeAreaLayout}>
          <View style={[styles.globeStage, narrow && styles.globeStageNarrow]}>
            <NetworkGlobe
              size={globeSize}
              maxDegree={2}
              zoom={zoom}
              onZoomChange={handleZoomChange}
              focusId={focusId}
              highlightId={preview?.id}
              hideChrome
              mePerson={mePerson}
              onInvite={() => router.push('/connect')}
              onFocusPerson={(p) => {
                setPreview(null);
                setFocusId(p.id);
              }}
              onOpenProfile={(p) => setPreview(p)}
              onResetView={resetView}
            />
          </View>

          <View style={styles.toolbar}>
            {focusId !== 'me' ? (
              <Pressable style={styles.toolBtn} onPress={() => setFocusId('me')}>
                <Glyph name="home" size={14} color={Colors.accent} />
                <Text style={styles.toolTxt}>You</Text>
              </Pressable>
            ) : null}
            <View style={styles.zoomRow}>
              <Pressable style={styles.iconBtn} onPress={() => setZoom(stepRingZoom(zoom, 'out'))}>
                <Glyph name="minus" size={16} color={Colors.text} />
              </Pressable>
              <Pressable style={styles.iconBtn} onPress={() => setZoom(stepRingZoom(zoom, 'in'))}>
                <Glyph name="plus" size={16} color={Colors.text} />
              </Pressable>
              <Pressable style={styles.toolBtn} onPress={resetView}>
                <Glyph name="locate" size={14} color={Colors.cyan} />
                <Text style={[styles.toolTxt, { color: Colors.cyan }]}>Reset</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={[styles.side, narrow && styles.sideNarrow]}>
          {preview ? (
            <View style={styles.preview}>
              <Pressable onPress={() => setPreview(null)} style={styles.backRow}>
                <Glyph name="chevron" size={16} color={Colors.textMuted} />
                <Text style={styles.backTxt}>Back to list</Text>
              </Pressable>
              {isGhostToSecond(preview) ? (
                <>
                  <Avatar initials="?" color="#64748B" size={72} />
                  <Text style={styles.previewName}>Confidential</Text>
                  <Text style={styles.previewMeta}>Details hidden · ghost mode</Text>
                  <Text style={styles.previewDeg}>
                    In reach · via {preview.via || 'mutual'}
                  </Text>
                  <Text style={styles.previewBio}>
                    This person is ghosted to 2nd circle. Ask {preview.via?.split(' ')[0] || 'your mutual'}{' '}
                    for an introduction to learn more.
                  </Text>
                </>
              ) : (
                <>
                  <Avatar
                    initials={isConfidential(preview) ? '?' : preview.initials}
                    photo={
                      isConfidential(preview)
                        ? undefined
                        : preview.id === 'me'
                          ? mePerson.photo
                          : preview.photo
                    }
                    color={isConfidential(preview) ? '#64748B' : preview.color}
                    size={72}
                  />
                  {!isConfidential(preview) && preview.showProfession !== false ? (
                    <Text style={styles.previewRole}>
                      {preview.id === 'me' ? personWorkLine(mePerson) : personWorkLine(preview)}
                    </Text>
                  ) : null}
                  <View style={styles.nameRow}>
                    <Text style={styles.previewName}>
                      {preview.id === 'me'
                        ? mePerson.name
                        : isConfidential(preview)
                          ? preview.profession
                          : preview.name}
                    </Text>
                  </View>
                  <Text style={styles.previewMeta}>
                    {isConfidential(preview)
                      ? 'Confidential · through the Founder'
                      : preview.location || 'Location hidden'}
                  </Text>
                  <Text style={styles.previewDeg}>
                    {preview.id === 'me'
                      ? 'You'
                      : preview.degree === 1
                        ? 'Direct · browse their professionals'
                        : preview.degree === 2
                          ? `In reach · via ${preview.via || 'mutual'}`
                          : 'Further out'}
                  </Text>
                  {!isConfidential(preview) && personSkills(preview).length > 0 ? (
                    <View style={styles.previewTags}>
                      {personSkills(preview).map((s) => (
                        <View key={s} style={styles.skillChip}>
                          <Text style={styles.skillChipTxt}>{s}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {!isConfidential(preview) && personSocialInterests(preview).length > 0 ? (
                    <View style={[styles.previewTags, styles.previewTagsDim]}>
                      {personSocialInterests(preview).map((s) => (
                        <View key={s} style={styles.socialChip}>
                          <Text style={styles.socialChipTxt}>{s}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </>
              )}
              <View style={{ gap: 8, marginTop: 16, width: '100%' }}>
                {!isGhostToSecond(preview) ? (
                  <PrimaryButton
                    title="Open profile"
                    onPress={() =>
                      preview.id === 'me'
                        ? router.push('/profile')
                        : router.push(`/person/${preview.id}`)
                    }
                  />
                ) : null}
                {preview.id !== 'me' ? (
                  <>
                    {!isGhostToSecond(preview) &&
                    canMessagePerson(preview, intros, notes) ? (
                      <PrimaryButton
                        title="Message"
                        onPress={() =>
                          router.push({
                            pathname: '/pulse/[id]',
                            params: { id: 'new', peerId: preview.id },
                          })
                        }
                      />
                    ) : !isGhostToSecond(preview) &&
                      preview.degree > 1 &&
                      shouldShowAskIntro(preview.id, notes) &&
                      allowsIntroRequests(preview) &&
                      (eligibleIntroBridges(preview).length > 0 ||
                        !!pendingIntroAsk(preview.id, intros)) ? (
                      <PrimaryButton
                        title="Message"
                        muted
                        onPress={() =>
                          showToast(
                            askIntroToMessageTip(preview.firstName || preview.name),
                            { tone: 'warm' }
                          )
                        }
                      />
                    ) : null}
                    {!isGhostToSecond(preview) ? (
                      <PrimaryButton
                        title={isSaved(preview.id) ? 'Saved' : 'Save'}
                        variant="secondary"
                        onPress={() => rememberPerson(preview.id)}
                      />
                    ) : null}
                    {preview.degree === 2 &&
                    shouldShowAskIntro(preview.id, notes) &&
                    allowsIntroRequests(preview) &&
                    eligibleIntroBridges(preview).length > 0 ? (
                      <IntroByPicker
                        person={preview}
                        variant={
                          isGhostToSecond(preview) || !canMessagePerson(preview, intros, notes)
                            ? 'primary'
                            : 'ghost'
                        }
                        disabled={
                          !!pendingIntroAsk(preview.id, intros) ||
                          !canRequestIntroTo(preview.id, notes, intros)
                        }
                        onDisabledPress={() =>
                          showToast(
                            pendingIntroAskMessage(
                              pendingIntroAsk(preview.id, intros),
                              preview.firstName || preview.name
                            )
                          )
                        }
                        onRequest={(bridge) => {
                          setIntroAsk({
                            personId: preview.id,
                            personName:
                              preview.firstName || preview.name.split(/\s+/)[0] || 'them',
                            bridge,
                          });
                          setPreview(null);
                        }}
                      />
                    ) : preview.degree === 1 &&
                      !isGhostToSecond(preview) &&
                      allowsMakingIntros(preview) ? (
                      <PrimaryButton
                        title="Ask to introduce"
                        variant="ghost"
                        onPress={() => {
                          // Open their orbit to pick a target — do not send an intro yet.
                          setFocusId(preview.id);
                          setPreview(null);
                        }}
                      />
                    ) : null}
                  </>
                ) : null}
              </View>
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: 24 }}
              showsVerticalScrollIndicator={false}
            >
              <View style={{ marginBottom: 14 }}>
                <Text style={styles.sectionLabel}>Direct · roles</Text>
                {people.filter((p) => p.degree === 1).map((p) => {
                  const active = focusId === p.id;
                  const hidden = isConfidential(p);
                  return (
                    <Pressable
                      key={p.id}
                      style={[styles.row, styles.rowDirect, active && styles.rowActive]}
                      onPress={() => {
                        setFocusId(p.id);
                        setPreview(p);
                      }}
                    >
                      <Avatar
                        initials={hidden ? '?' : p.initials}
                        photo={hidden ? undefined : p.photo}
                        color={hidden ? '#64748B' : p.color}
                        size={40}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.rowRole} numberOfLines={1}>
                          {p.profession}
                        </Text>
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {hidden
                            ? `Confidential${p.location ? ` · ${p.location}` : ''}`
                            : `${p.name}${p.location ? ` · ${p.location}` : ''}`}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
                {people.some((p) => p.degree === 2) ? (
                  <Text style={[styles.sectionLabel, { marginTop: 12 }]}>
                    {demoMode ? 'In reach · roles' : '2nd circle'}
                  </Text>
                ) : null}
                {people.filter((p) => p.degree === 2).map((p) => {
                  const active = focusId === p.id;
                  const hidden = isConfidential(p);
                  return (
                    <Pressable
                      key={p.id}
                      style={[styles.row, styles.rowThrough, active && styles.rowActive]}
                      onPress={() => {
                        setFocusId(p.id);
                        setPreview(p);
                      }}
                    >
                      <Avatar
                        initials={hidden ? '?' : p.initials}
                        photo={hidden ? undefined : p.photo}
                        color={hidden ? '#64748B' : p.color}
                        size={40}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.rowRole} numberOfLines={1}>
                          {p.profession}
                        </Text>
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {hidden
                            ? `Confidential${p.location ? ` · ${p.location}` : ''}`
                            : `${p.name}${p.location ? ` · ${p.location}` : ''} · via ${p.via || 'mutual'}`}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
                <Pressable
                  style={[styles.row, styles.rowInvite]}
                  onPress={() => router.push('/connect')}
                >
                  <View style={styles.plusAvatar}>
                    <Glyph name="plus" size={18} color={Colors.accent} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowName}>Invite someone</Text>
                    <Text style={styles.rowMeta}>Open seats on your orbit</Text>
                  </View>
                </Pressable>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
      <IntroNoteSheet
        visible={!!introAsk}
        title={`Get introduced to ${introAsk?.personName || 'them'}`}
        body="Add a short note, or send without one."
        placeholder="Optional note"
        confirmLabel="Send with note"
        skipLabel="Send without a note"
        onClose={() => setIntroAsk(null)}
        onConfirm={(note) => {
          if (!introAsk) return;
          requestIntro(introAsk.personId, note, introAsk.bridge);
          setIntroAsk(null);
          router.push('/introductions');
        }}
        onSkip={() => {
          if (!introAsk) return;
          requestIntro(introAsk.personId, '', introAsk.bridge);
          setIntroAsk(null);
          router.push('/introductions');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.bg, paddingLeft: 20, paddingRight: 24, paddingTop: 16, paddingBottom: 12 },
  pageNarrow: { paddingLeft: 12, paddingRight: 12, paddingTop: 10, paddingBottom: 88 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statsWrap: { position: 'relative', zIndex: 5, flexShrink: 1 },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: 'rgba(12,12,22,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.22)',
    borderRadius: 18,
    paddingLeft: 18,
    paddingRight: 8,
    paddingVertical: 8,
  },
  statsRowNarrow: { gap: 10, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 },
  stat: { alignItems: 'flex-start', minWidth: 48 },
  statRule: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.08)' },
  statNum: { color: '#fff', fontSize: 20, fontWeight: '800', letterSpacing: -0.4, lineHeight: 22 },
  statNumNarrow: { fontSize: 17 },
  statLbl: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: 2,
  },
  help: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  helpNarrow: { width: 36, height: 36, borderRadius: 18 },
  helpOn: { backgroundColor: 'rgba(167,139,250,0.18)' },
  helpMark: { color: '#C4B5FD', fontSize: 15, fontWeight: '800' },
  tip: {
    position: 'absolute',
    top: 64,
    left: 0,
    width: 280,
    backgroundColor: '#12121C',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.35)',
    padding: 14,
    zIndex: 80,
  },
  tipNarrow: { width: undefined, right: 0, maxWidth: '92%' as unknown as number },
  tipBtn: { marginTop: 12, alignSelf: 'flex-start' },
  tipTitle: { color: '#fff', fontWeight: '800', fontSize: 13, marginBottom: 6 },
  tipBody: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  tipLink: { color: '#67E8F9', fontWeight: '700', fontSize: 13 },
  bell: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.35)',
    backgroundColor: 'rgba(12,12,22,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dot: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.accentStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  dotText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  body: { flex: 1, flexDirection: 'row', gap: 16, minHeight: 0 },
  bodyNarrow: { flexDirection: 'column', gap: 10 },
  globeCol: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    justifyContent: 'space-between',
  },
  globeColNarrow: { flexGrow: 0, flexBasis: 'auto', minHeight: 280 },
  globeStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 4,
    minHeight: 0,
    overflow: 'hidden',
  },
  globeStageNarrow: { flexGrow: 0, overflow: 'hidden' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingTop: 4,
    paddingBottom: 2,
    marginTop: 'auto' as unknown as number,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 3,
  },
  segmentItem: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radii.full },
  segmentItemActive: { backgroundColor: Colors.accentSoft },
  segmentText: { color: Colors.textMuted, fontWeight: '700', fontSize: 12 },
  segmentTextActive: { color: Colors.accent },
  zoomRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
  },
  toolTxt: { color: Colors.accent, fontWeight: '700', fontSize: 12 },
  side: {
    width: 300,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    minHeight: 0,
  },
  sideNarrow: {
    width: '100%',
    maxHeight: 280,
    flexShrink: 0,
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
    marginBottom: 6,
    borderWidth: 1,
  },
  rowDirect: {
    backgroundColor: 'rgba(34,211,238,0.06)',
    borderColor: 'rgba(34,211,238,0.16)',
  },
  rowThrough: {
    backgroundColor: 'rgba(167,139,250,0.06)',
    borderColor: 'rgba(167,139,250,0.2)',
  },
  rowInvite: {
    backgroundColor: 'rgba(167,139,250,0.06)',
    borderColor: 'rgba(167,139,250,0.22)',
    borderStyle: 'dashed',
  },
  plusAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(167,139,250,0.55)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.72)',
  },
  rowActive: { borderColor: Colors.accent, backgroundColor: Colors.accentSoft },
  rowName: { color: Colors.text, fontWeight: '600', fontSize: 13 },
  rowRole: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
  rowMeta: { color: Colors.textMuted, fontSize: 11, marginTop: 2 },
  preview: { alignItems: 'center', paddingTop: 4 },
  backRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, marginBottom: 14 },
  backTxt: { color: Colors.textMuted, fontSize: 12, fontWeight: '600' },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
  previewRole: {
    color: Colors.accent,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 12,
    letterSpacing: -0.3,
  },
  previewName: { color: Colors.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  previewTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
  },
  previewTagsDim: { opacity: 0.55, marginTop: 6 },
  skillChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  skillChipTxt: { color: Colors.accent, fontSize: 11, fontWeight: '600' },
  socialChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  socialChipTxt: { color: Colors.textMuted, fontSize: 10, fontWeight: '500' },
  first10k: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(167,139,250,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.5)',
  },
  first10kText: {
    color: '#C4B5FD',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  previewMeta: { color: Colors.textSecondary, marginTop: 4, textAlign: 'center' },
  previewDeg: { color: Colors.accent, marginTop: 6, fontWeight: '600', fontSize: 12 },
  previewBio: { color: Colors.textSecondary, marginTop: 12, lineHeight: 20, textAlign: 'center' },
});
