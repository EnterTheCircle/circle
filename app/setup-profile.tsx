import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { LocationPicker } from '@/components/LocationPicker';
import { Avatar, PrimaryButton } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { defaultAvatar, initialsFromName } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { hasRealPhoto, toShareablePhoto } from '@/lib/avatars';
import { pickProfilePhoto } from '@/lib/pickProfilePhoto';
import { OPEN_TO_DEFAULT } from '@/lib/openTo';
import { LIMITS, derivedInitials, nameNeedsInitials } from '@/lib/inputLimits';
import { validateProfileFields } from '@/lib/profileFields';
import { DobField } from '@/components/DobField';
import { isKnownUsLocation, resolveUsCityLabel } from '@/lib/usLocations';
import { validateDobIso } from '@/lib/dob';

const INTEREST_CHIPS = [
  'Coffee',
  'Hiking',
  'Film',
  'Music',
  'Running',
  'Climbing',
  'Yoga',
  'Food',
  'Travel',
  'Design',
  'Startups',
  'Sports',
  'Art',
  'Books',
  'Cooking',
  'Gaming',
  'Photography',
  'Dogs',
  'Wine',
  'Dance',
] as const;

type Step = 'dob' | 'profession' | 'interests' | 'location' | 'photo';
const STEPS: Step[] = ['dob', 'profession', 'interests', 'location', 'photo'];

function splitName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' ') || '',
  };
}

function cityFromGeocode(places: Location.LocationGeocodedAddress[]): string | null {
  for (const p of places) {
    const hit = resolveUsCityLabel({
      city: p.city,
      subregion: p.subregion,
      district: (p as { district?: string }).district,
      region: p.region,
      postalCode: p.postalCode,
    });
    if (hit) return hit;
  }
  return null;
}

export default function SetupProfileScreen() {
  const insets = useSafeAreaInsets();
  const { profile, account, updateProfile, updateAccount, completeProfileSetup, showToast } =
    useApp();

  const seeded = splitName(profile.name || '');
  const [step, setStep] = useState<Step>('dob');
  const [firstName] = useState(seeded.firstName);
  const [lastName] = useState(seeded.lastName);
  const [photo, setPhoto] = useState(
    hasRealPhoto(profile.photo) ? profile.photo : defaultAvatar()
  );
  const [location, setLocation] = useState(profile.location || '');
  const [selectedInterests, setSelectedInterests] = useState<string[]>(
    (profile.interests || []).filter(Boolean)
  );
  const [profession, setProfession] = useState(
    profile.profession && profile.profession !== 'Member' ? profile.profession : ''
  );
  const [company, setCompany] = useState(profile.company || '');
  const [busy, setBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState(profile.dateOfBirth || '');
  const [wishOpen, setWishOpen] = useState(false);
  const wishedFor = useRef('');
  const [fade] = useState(() => new Animated.Value(1));
  const orbitInitials = derivedInitials(seeded.firstName, seeded.lastName);

  const displayName = useMemo(
    () => [firstName, lastName].filter(Boolean).join(' ') || 'You',
    [firstName, lastName]
  );

  const stepIndex = STEPS.indexOf(step);

  const goStep = (next: Step) => {
    Animated.timing(fade, {
      toValue: 0,
      duration: 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setStep(next);
      setFormError('');
      Animated.timing(fade, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    });
  };

  const onDobChange = (iso: string) => {
    setDateOfBirth(iso);
    setFormError('');
    const ok = validateDobIso(iso);
    if (ok.ok && wishedFor.current !== iso) {
      wishedFor.current = iso;
      setWishOpen(true);
    }
  };

  const shareLocation = async () => {
    if (locBusy) return;
    setLocBusy(true);
    setFormError('');
    try {
      const services = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!services) {
        setFormError('Location is off — turn it on, or type your city below.');
        return;
      }
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setFormError('Location permission denied — pick a city below.');
        return;
      }
      let coords = (
        await Location.getLastKnownPositionAsync({
          maxAge: 1000 * 60 * 30,
          requiredAccuracy: 5000,
        })
      )?.coords;
      if (!coords) {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        coords = pos.coords;
      }
      const places = await Location.reverseGeocodeAsync({
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
      const matched = cityFromGeocode(places);
      if (!matched) {
        setFormError('Couldn’t match your city — type it below.');
        return;
      }
      setLocation(matched);
      showToast(`Based in ${matched}`, { tone: 'warm' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/not available|unavailable|ExponentLocation/i.test(msg)) {
        setFormError('Location needs a fresh app build — type your city below for now.');
      } else {
        setFormError('Couldn’t read location — type your city below.');
      }
    } finally {
      setLocBusy(false);
    }
  };

  const toggleInterest = (tag: string) => {
    setSelectedInterests((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 8) {
        showToast('Pick up to 8 interests', { tone: 'warm' });
        return prev;
      }
      return [...prev, tag];
    });
  };

  const advanceFromDob = () => {
    const dob = validateDobIso(dateOfBirth);
    if (!dob.ok) {
      setFormError(dob.error);
      return;
    }
    if (!firstName.trim() || !lastName.trim()) {
      setFormError('Your name from signup is missing — go back and sign up again.');
      return;
    }
    goStep('profession');
  };

  const advanceFromProfession = () => {
    if (profession.trim().length < 2) {
      setFormError('Profession is required.');
      return;
    }
    goStep('interests');
  };

  const advanceFromLocation = () => {
    if (location.trim().length < 2) {
      setFormError('Location is required.');
      return;
    }
    if (!isKnownUsLocation(location.trim())) {
      setFormError('Pick a city or state from the list.');
      return;
    }
    goStep('photo');
  };

  const finish = async () => {
    if (busy) return;
    setFormError('');
    const shareable = (await toShareablePhoto(photo)) || (photo || '');
    const checked = validateProfileFields({
      firstName,
      lastName,
      location,
      profession,
      company,
      interests: selectedInterests,
      photo: shareable || undefined,
      dateOfBirth,
    });
    if (!checked.ok) {
      setFormError(checked.error);
      showToast(checked.error, { tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      const nextAccount = {
        ...account,
        contactChannel: 'mycircle' as const,
        contactHandle: '',
      };
      updateAccount(nextAccount);
      const saved = await updateProfile({
        name: checked.name,
        photo: checked.photo || shareable || photo,
        location: checked.location,
        profession: checked.profession,
        company: checked.company,
        pronouns: profile.pronouns || '',
        interests: checked.interests,
        dateOfBirth: checked.dateOfBirth,
        languages: profile.languages?.length ? profile.languages : ['English'],
        openTo: profile.openTo || OPEN_TO_DEFAULT,
        orbitInitials: nameNeedsInitials(checked.firstName)
          ? (orbitInitials || derivedInitials(checked.firstName, checked.lastName)).slice(
              0,
              LIMITS.initials
            )
          : '',
        contactChannel: 'mycircle',
        contactHandle: '',
      });
      if (!saved.ok) {
        const msg = saved.error || 'Could not save profile — try again';
        setFormError(msg);
        showToast(msg, { tone: 'error' });
        return;
      }
      await completeProfileSetup(nextAccount);
      router.replace('/layers-intro');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not save profile — try again';
      setFormError(msg);
      showToast(msg, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    // Prefill DOB wish if already set from a prior attempt
    if (dateOfBirth && validateDobIso(dateOfBirth).ok) {
      wishedFor.current = dateOfBirth;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title =
    step === 'dob'
      ? 'When’s your birthday?'
      : step === 'profession'
        ? 'What do you do?'
        : step === 'interests'
          ? 'What are you into?'
          : step === 'location'
            ? 'Where are you based?'
            : 'Add a photo';

  const lead =
    step === 'dob'
      ? 'Private — only used so we can celebrate you.'
      : step === 'profession'
        ? 'Let people know what they can reach out to you for.'
        : step === 'interests'
          ? 'Tap a few. Skip anytime — you can change these later.'
          : step === 'location'
            ? 'Share where you are, or type a city.'
            : 'A clear face photo helps people recognize you.';

  return (
    <KeyboardScreen
      style={[styles.screen, { paddingTop: insets.top + 8 }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, 16) + 24 },
      ]}
    >
      <View style={styles.topRow}>
        <Logo size={28} />
        <Text style={styles.stepCount}>
          {stepIndex + 1} / {STEPS.length}
        </Text>
      </View>

      <View style={styles.progressTrack}>
        {STEPS.map((s, i) => (
          <View
            key={s}
            style={[styles.progressSeg, i <= stepIndex && styles.progressSegOn]}
          />
        ))}
      </View>

      <Animated.View style={{ opacity: fade }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{lead}</Text>

        {step === 'dob' ? (
          <View style={styles.stepBody}>
            <DobField
              value={dateOfBirth}
              onChange={onDobChange}
              label="Date of birth"
              hint="Private · you must be 18+"
            />
            {formError ? <Text style={styles.formError}>{formError}</Text> : null}
            <PrimaryButton
              handoff
              title="Continue"
              onPress={advanceFromDob}
              style={{ marginTop: 12 }}
            />
          </View>
        ) : null}

        {step === 'profession' ? (
          <View style={styles.stepBody}>
            <View style={styles.field}>
              <Text style={styles.label}>Profession *</Text>
              <TextInput
                value={profession}
                onChangeText={(t) => {
                  setProfession(t.slice(0, LIMITS.profession));
                  setFormError('');
                }}
                placeholder="Product designer"
                placeholderTextColor={Colors.textMuted}
                style={styles.input}
                autoComplete="organization-title"
                textContentType="jobTitle"
                autoCapitalize="words"
                maxLength={LIMITS.profession}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Company (optional)</Text>
              <TextInput
                value={company}
                onChangeText={(t) => setCompany(t.slice(0, LIMITS.company))}
                placeholder="Company"
                placeholderTextColor={Colors.textMuted}
                style={styles.input}
                autoComplete="organization"
                textContentType="organizationName"
                autoCapitalize="words"
                maxLength={LIMITS.company}
              />
            </View>
            <Text style={styles.warmNote}>
              A clear role helps people know when to introduce you — jobs, advice, or just a hello.
            </Text>
            {formError ? <Text style={styles.formError}>{formError}</Text> : null}
            <PrimaryButton
              handoff
              title="Continue"
              onPress={advanceFromProfession}
              style={{ marginTop: 12 }}
            />
            <Pressable onPress={() => goStep('dob')} style={styles.backLink} hitSlop={8}>
              <Text style={styles.backLinkTxt}>Back</Text>
            </Pressable>
          </View>
        ) : null}

        {step === 'interests' ? (
          <View style={styles.stepBody}>
            <View style={styles.chips}>
              {INTEREST_CHIPS.map((tag) => {
                const on = selectedInterests.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    onPress={() => toggleInterest(tag)}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipTxt, on && styles.chipTxtOn]}>{tag}</Text>
                  </Pressable>
                );
              })}
            </View>
            <PrimaryButton
              handoff
              title="Continue"
              onPress={() => goStep('location')}
              style={{ marginTop: 16 }}
            />
            <Pressable onPress={() => goStep('location')} style={styles.skipBtn} hitSlop={8}>
              <Text style={styles.skipTxt}>Skip</Text>
            </Pressable>
            <Pressable onPress={() => goStep('profession')} style={styles.backLink} hitSlop={8}>
              <Text style={styles.backLinkTxt}>Back</Text>
            </Pressable>
          </View>
        ) : null}

        {step === 'location' ? (
          <View style={styles.stepBody}>
            <Pressable
              onPress={() => void shareLocation()}
              disabled={locBusy}
              style={({ pressed }) => [
                styles.shareLocBtn,
                pressed && !locBusy && { opacity: 0.9 },
                locBusy && { opacity: 0.55 },
              ]}
            >
              <Ionicons name="navigate-outline" size={18} color={Colors.bg} />
              <Text style={styles.shareLocTxt}>
                {locBusy ? 'Finding you…' : 'Share my location'}
              </Text>
            </Pressable>
            <Text style={styles.orLine}>or type a city</Text>
            <LocationPicker value={location} onChange={setLocation} label="City or state *" />
            {formError ? <Text style={styles.formError}>{formError}</Text> : null}
            <PrimaryButton
              handoff
              title="Continue"
              onPress={advanceFromLocation}
              style={{ marginTop: 12 }}
            />
            <Pressable onPress={() => goStep('interests')} style={styles.backLink} hitSlop={8}>
              <Text style={styles.backLinkTxt}>Back</Text>
            </Pressable>
          </View>
        ) : null}

        {step === 'photo' ? (
          <View style={styles.stepBody}>
            <Pressable
              onPress={async () => {
                const uri = await pickProfilePhoto();
                if (!uri) return;
                setPhoto(uri);
                showToast('Looking good');
              }}
              style={styles.photoHero}
              accessibilityRole="button"
              accessibilityLabel="Choose profile photo"
            >
              <Avatar
                initials={initialsFromName(displayName)}
                photo={photo}
                color={Colors.accent}
                size={168}
                glow
              />
              <View style={styles.photoBadge}>
                <Ionicons name="camera" size={16} color={Colors.bg} />
                <Text style={styles.photoBadgeTxt}>Add photo</Text>
              </View>
            </Pressable>
            {formError ? <Text style={styles.formError}>{formError}</Text> : null}
            <PrimaryButton
              handoff
              title={busy ? 'Saving…' : 'Complete'}
              onPress={() => void finish()}
              disabled={busy}
              style={{ marginTop: 20 }}
            />
            <Pressable onPress={() => goStep('location')} style={styles.backLink} hitSlop={8}>
              <Text style={styles.backLinkTxt}>Back</Text>
            </Pressable>
          </View>
        ) : null}
      </Animated.View>

      <Modal
        visible={wishOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setWishOpen(false)}
      >
        <View style={styles.wishBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setWishOpen(false)} />
          <View style={styles.wishCard}>
            <Text style={styles.wishEmoji}>✦</Text>
            <Text style={styles.wishTitle}>We’ll make sure to wish you!</Text>
            <Text style={styles.wishBody}>
              Your birthday stays private — Circle just keeps the date so we can celebrate you.
            </Text>
            <PrimaryButton
              title="Nice"
              onPress={() => setWishOpen(false)}
              style={{ marginTop: 8, alignSelf: 'stretch' }}
            />
          </View>
        </View>
      </Modal>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: 10,
  },
  stepCount: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansMedium,
    fontSize: 13,
    letterSpacing: 0.4,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: Spacing.lg,
    marginBottom: 18,
  },
  progressSeg: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(244, 240, 232, 0.08)',
  },
  progressSegOn: {
    backgroundColor: Colors.accent,
  },
  content: { paddingHorizontal: Spacing.lg, gap: 4 },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 18,
  },
  stepBody: { gap: 4 },
  field: { marginBottom: 12 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.text,
    fontSize: 15,
    letterSpacing: 0,
  },
  warmNote: {
    color: Colors.accent,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 8,
    marginTop: 4,
  },
  formError: {
    color: Colors.danger,
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
    marginBottom: 4,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.28)',
    backgroundColor: Colors.bgElevated,
  },
  chipOn: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  chipTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  chipTxtOn: { color: Colors.bg },
  skipBtn: { alignSelf: 'center', paddingVertical: 12 },
  skipTxt: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  backLink: { alignSelf: 'center', paddingVertical: 8 },
  backLinkTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 13,
  },
  shareLocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 14,
    marginBottom: 14,
  },
  shareLocTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
  },
  orLine: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 10,
  },
  photoHero: {
    alignSelf: 'center',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  photoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    backgroundColor: Colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.full,
  },
  photoBadgeTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  wishBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  wishCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.35)',
    paddingHorizontal: 22,
    paddingVertical: 24,
    alignItems: 'center',
    gap: 8,
  },
  wishEmoji: {
    color: Colors.accent,
    fontSize: 28,
    marginBottom: 4,
  },
  wishTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 22,
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  wishBody: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 6,
  },
});
