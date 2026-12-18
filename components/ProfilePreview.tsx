import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  Person,
  isIdentityHidden,
  locationStateAbbr,
  personSkills,
  personSocialInterests,
  privacyPublicLine,
} from '@/constants/mockData';
import { ADD_COPY } from '@/constants/addCopy';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { Avatar, Badge, PrimaryButton } from '@/components/ui';
import { HoldToConfirm } from '@/components/motionPrimitives';
import { IntroByPicker } from '@/components/IntroByPicker';
import { personWorkLine, profileRelationshipLabel } from '@/lib/profileDisplay';

export function ProfilePreview({
  person,
  onView,
  onMessage,
  onMessageBlocked,
  onSave,
  onIntro,
  onAskPending,
  onAddToCircle,
  onRemove,
  onClose,
  saved,
  canMessage,
  canAskIntro = true,
  askPending = false,
  preferBridgeId,
  bottomInset = 0,
}: {
  person: Person;
  onView: () => void;
  onMessage?: () => void;
  /** Grey Message tap — tip to ask for an intro first. */
  onMessageBlocked?: () => void;
  onSave: () => void;
  onIntro: (bridge?: { id: string; name: string }) => void;
  /** Dimmed Get introduced was tapped — already asked. */
  onAskPending?: () => void;
  onAddToCircle?: () => void;
  onRemove?: () => void;
  onClose: () => void;
  saved: boolean;
  canMessage?: boolean;
  /** False when an open Pulse chat already exists with this person. */
  canAskIntro?: boolean;
  /** Ask is already in flight — show Get introduced dimmed. */
  askPending?: boolean;
  preferBridgeId?: string;
  bottomInset?: number;
}) {
  const hidden = isIdentityHidden(person);
  const known = person.layer === 'known';
  const first = person.firstName || person.name.split(/\s+/)[0] || 'them';
  const role = personWorkLine(person);
  const skills = useMemo(() => (hidden ? [] : personSkills(person)), [hidden, person]);
  const social = useMemo(() => (hidden ? [] : personSocialInterests(person)), [hidden, person]);
  const publicLine = hidden ? privacyPublicLine(person) : null;
  const region = hidden ? locationStateAbbr(person.location) : null;

  return (
    <View style={[styles.wrap, { marginBottom: bottomInset }]}>
      <LinearGradient
        colors={['transparent', 'rgba(5,5,8,0.88)', Colors.bg]}
        style={styles.fade}
        pointerEvents="none"
      />
      <View style={styles.card}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Pressable onPress={onView} hitSlop={6}>
            {hidden ? (
              <Avatar initials="?" color="#64748B" size={52} glow />
            ) : (
              <Avatar
                initials={person.initials}
                color={person.color}
                size={52}
                glow
                photo={person.photo}
              />
            )}
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            {hidden ? (
              <>
                <Text style={[styles.name, styles.nameGhost]} numberOfLines={1}>
                  Confidential
                </Text>
                <Text style={styles.role} numberOfLines={2}>
                  {publicLine && publicLine !== 'Private'
                    ? publicLine
                    : person.showProfession === false
                      ? 'Details private'
                      : personWorkLine(person) || profileRelationshipLabel(person)}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {[region && publicLine?.includes(region) ? null : region, person.via ? `via ${person.via}` : null]
                    .filter(Boolean)
                    .join(' · ') || profileRelationshipLabel(person)}
                </Text>
              </>
            ) : (
              <>
                {person.showProfession !== false && role ? (
                  <Text style={styles.role} numberOfLines={2}>
                    {role}
                  </Text>
                ) : null}
                <Pressable onPress={onView}>
                  <View style={styles.row}>
                    <Text style={styles.name} numberOfLines={1}>
                      {person.name}
                    </Text>
                    {person.verified ? <Badge label="VERIFIED" tone="cyan" /> : null}
                  </View>
                </Pressable>
                <Text style={styles.meta} numberOfLines={1}>
                  {[
                    person.showLocation === false ? null : person.location,
                    profileRelationshipLabel({
                      ...person,
                      layer: known ? 'known' : person.layer,
                    }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {person.via ? ` · via ${person.via}` : ''}
                </Text>
              </>
            )}
          </View>
          <Pressable onPress={onClose} style={styles.close} hitSlop={10}>
            <Ionicons name="close" size={18} color={Colors.textSecondary} />
          </Pressable>
        </View>

        {!hidden && skills.length > 0 ? (
          <View style={styles.tags}>
            {skills.map((i) => (
              <View key={i} style={styles.skillTag}>
                <Text style={styles.skillText}>{i}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {!hidden && social.length > 0 ? (
          <View style={styles.socialRow}>
            {social.map((i) => (
              <View key={i} style={styles.socialTag}>
                <Text style={styles.socialText}>{i}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Get introduced: primary when Message is gone; dimmed when ask is already out. */}
        {person.degree > 1 &&
        person.id !== 'me' &&
        !known &&
        (canAskIntro || askPending) &&
        !canMessage ? (
          <View style={{ marginTop: 14 }}>
            <IntroByPicker
              person={person}
              preferBridgeId={preferBridgeId}
              variant="primary"
              disabled={askPending}
              onRequest={onIntro}
              onDisabledPress={onAskPending}
            />
          </View>
        ) : null}

        <View style={styles.actions}>
          {person.id === 'me' ? (
            <PrimaryButton title="My Profile" onPress={onView} style={{ flex: 1 }} />
          ) : (
            <>
              {!hidden && canMessage && onMessage ? (
                <PrimaryButton title="Message" variant="secondary" onPress={onMessage} style={{ flex: 1 }} />
              ) : !hidden &&
                !canMessage &&
                (canAskIntro || askPending) &&
                person.degree > 1 &&
                (onMessageBlocked || onMessage) ? (
                <PrimaryButton
                  title="Message"
                  variant="secondary"
                  muted
                  onPress={onMessageBlocked || onMessage || (() => {})}
                  style={{ flex: 1 }}
                />
              ) : null}
              {!hidden ? (
                <PrimaryButton
                  title={saved ? 'Saved' : 'Save'}
                  onPress={onSave}
                  variant="secondary"
                  style={{ flex: 1 }}
                />
              ) : null}
            </>
          )}
        </View>
        {person.degree === 1 && person.id !== 'me' && !known && canAskIntro ? (
          <PrimaryButton
            title="Ask for intro"
            onPress={onIntro}
            variant="primary"
            style={{ marginTop: 8 }}
          />
        ) : null}
        {person.degree > 1 &&
        person.id !== 'me' &&
        !known &&
        (canAskIntro || askPending) &&
        canMessage ? (
          <View style={{ marginTop: 8 }}>
            <IntroByPicker
              person={person}
              preferBridgeId={preferBridgeId}
              variant="primary"
              disabled={askPending}
              onRequest={onIntro}
              onDisabledPress={onAskPending}
            />
          </View>
        ) : null}
        {person.degree === 1 && person.id !== 'me' && !known && onRemove ? (
          <HoldToConfirm
            label={`Hold to remove ${first}`}
            holdingLabel="Keep holding…"
            doneLabel="Removed"
            onConfirm={onRemove}
            style={{ marginTop: 10 }}
          />
        ) : null}
        {known ? (
          <PrimaryButton
            title={ADD_COPY.addToCircle}
            onPress={onAddToCircle || onView}
            variant="ghost"
            style={{ marginTop: 8 }}
            handoff
          />
        ) : null}
        {known && person.id !== 'me' && onRemove ? (
          <HoldToConfirm
            label={`Hold to remove ${first}`}
            holdingLabel="Keep holding…"
            doneLabel="Removed"
            onConfirm={onRemove}
            style={{ marginTop: 10 }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 0,
  },
  fade: {
    position: 'absolute',
    left: -Spacing.lg,
    right: -Spacing.lg,
    top: -36,
    height: 40,
  },
  card: {
    backgroundColor: 'rgba(28,25,22,0.96)',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    paddingBottom: Spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.borderStrong,
    marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  role: {
    color: Colors.accent,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  name: { color: Colors.text, fontSize: 14, fontWeight: '600', maxWidth: '70%' },
  nameGhost: { color: Colors.textSecondary, fontStyle: 'italic' },
  meta: { color: Colors.textMuted, fontSize: 12, marginTop: 3 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  skillTag: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(214,180,119,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  skillText: { color: Colors.accent, fontSize: 11, fontWeight: '600' },
  socialRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, opacity: 0.55 },
  socialTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radii.full,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  socialText: { color: Colors.textMuted, fontSize: 10, fontWeight: '500' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
