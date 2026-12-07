import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountState, useApp } from '@/context/AppContext';
import { CircleChannel } from '@/lib/circleAuth';
import { LocationPicker } from '@/components/LocationPicker';
import { Colors, Fonts, Radii } from '@/constants/theme';
import {
  checkOptionalEmail,
  checkPhone,
  findEmailForPhone,
  signIn,
  signInWithPhoneOtp,
  signUp,
} from '@/lib/circleAuth';
import {
  OTP_LENGTH,
  OTP_RESEND_COOLDOWN_SEC,
  clearPhoneOtp,
  formatPhoneMask,
  maskPhone,
  sendPhoneOtp,
  verifyPhoneOtp,
} from '@/lib/phoneOtp';
import { defaultAvatar } from '@/constants/mockData';
import { api, apiEnabled } from '@/lib/api';

import { Ionicons } from '@expo/vector-icons';
import { CircleMark, Logo } from '@/components/Logo';
import { BRAND } from '@/lib/brand';
import { handleFromLinkedInUrl, linkedInProfileUrl } from '@/lib/linkedinHandle';
/** Native driver is flaky for multi-prop web animations — callbacks never fire. */
const NATIVE = Platform.OS !== 'web';

type Phase = 'landing' | 'story' | 'auth' | 'otp';
/** Primary: phone + password. Recovery + one-time sign-on: OTP (no password-reset form). */
type AuthMode = 'signin' | 'signup' | 'forgot' | 'otp_login';
type OtpIntent = 'signup' | 'recovery' | 'login';
/** Sign-up: LinkedIn match first, then account credentials. */
type SignupStep = 'match' | 'account';

type LinkedInCandidate = {
  id: string;
  name: string;
  profession: string;
  company?: string;
  location: string;
  interests: string[];
  languages: string[];
  headline: string;
  photoUrl?: string;
  linkedinUrl?: string;
  rationale?: string;
};

const NODES = [
  { angle: 12, r: 0.48, size: 11 },
  { angle: 48, r: 0.56, size: 14 },
  { angle: 86, r: 0.50, size: 10 },
  { angle: 128, r: 0.58, size: 15 },
  { angle: 168, r: 0.47, size: 12 },
  { angle: 210, r: 0.55, size: 13 },
  { angle: 252, r: 0.49, size: 11 },
  { angle: 294, r: 0.57, size: 14 },
  { angle: 336, r: 0.48, size: 10 },
  { angle: 70, r: 0.72, size: 8 },
  { angle: 160, r: 0.70, size: 9 },
  { angle: 250, r: 0.71, size: 8 },
  { angle: 320, r: 0.69, size: 9 },
];

const STORY_STEPS = [
  {
    title: 'See who you can reach',
    body: 'Your people sit on an orbit — by role, not a feed. Tap anyone to browse who they know.',
    glyph: '◎',
  },
  {
    title: 'Import your profile',
    body: 'Picture, hometown, languages, interests. Soft LinkedIn suggest — confirm before anything saves.',
    glyph: '⌕',
  },
  {
    title: 'Ask for warm intros',
    body: 'Need someone in reach? Ask the mutual. Jobs and referrals through people you trust.',
    glyph: '↝',
  },
];

/**
 * Enter the Circle funnel (app + web): landing → story → auth / demo.
 */
export default function LandingPage() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { enterFromLanding, recognizeFounder, updateProfile, showToast } = useApp();
  const [phase, setPhase] = useState<Phase>('landing');
  const [storyIndex, setStoryIndex] = useState(0);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [signupStep, setSignupStep] = useState<SignupStep>('match');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [profession, setProfession] = useState('');
  const [company, setCompany] = useState('');
  const [photo, setPhoto] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [linkedinHandle, setLinkedinHandle] = useState('');
  const [candidates, setCandidates] = useState<LinkedInCandidate[]>([]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupNote, setLookupNote] = useState('');
  const [phone, setPhone] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [channel, setChannel] = useState<CircleChannel>('whatsapp');
  const [credential, setCredential] = useState('');
  const [city, setCity] = useState('');
  /** Sign-in / OTP identifier — phone only. */
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authInfo, setAuthInfo] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [otpInfo, setOtpInfo] = useState('');
  const [otpIntent, setOtpIntent] = useState<OtpIntent>('signup');
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const entering = useRef(false);

  const setPhoneMasked = (raw: string) => setPhone(formatPhoneMask(raw));
  const setSignInPhoneMasked = (raw: string) => setEmail(formatPhoneMask(raw));

  // Capture GitHub Pages invite links: /circle/?join=<code>
  useEffect(() => {
    void (async () => {
      const { captureJoinQueryFromWindow, stashPendingJoin } = await import('@/lib/pendingJoin');
      const code = captureJoinQueryFromWindow();
      if (code) await stashPendingJoin(code);
    })();
  }, []);

  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const expand = useRef(new Animated.Value(0)).current;
  const fadeUi = useRef(new Animated.Value(1)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const storyFade = useRef(new Animated.Value(1)).current;

  const stage = Math.min(width * 0.86, height * 0.62, Platform.OS === 'web' ? 720 : 420);

  // Only spin the crest on the landing phase — web Animated (no native driver)
  // was keeping the funnel warm even on story/auth and eating frames.
  useEffect(() => {
    if (phase !== 'landing') {
      spin.stopAnimation();
      pulse.stopAnimation();
      return;
    }
    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 52000,
        easing: Easing.linear,
        useNativeDriver: NATIVE,
      })
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: NATIVE,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: NATIVE,
        }),
      ])
    );
    spinLoop.start();
    pulseLoop.start();
    return () => {
      spinLoop.stop();
      pulseLoop.stop();
    };
  }, [phase, spin, pulse]);

  useEffect(() => {
    if (phase !== 'story') return;
    storyFade.setValue(0);
    Animated.timing(storyFade, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    }).start();
  }, [storyIndex, phase, storyFade]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const startEnter = () => {
    if (entering.current || phase !== 'landing') return;
    entering.current = true;

    // How-it-works story retired — land → auth → layers-intro (post profile) → orbit.
    let advanced = false;
    const goAuthFromLanding = () => {
      if (advanced) return;
      advanced = true;
      setPhase('auth');
      entering.current = false;
    };

    Animated.parallel([
      Animated.timing(fadeUi, {
        toValue: 0,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: NATIVE,
      }),
      Animated.timing(expand, {
        toValue: 1,
        duration: 900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: NATIVE,
      }),
      Animated.sequence([
        Animated.timing(flash, { toValue: 0.85, duration: 200, useNativeDriver: NATIVE }),
        Animated.timing(flash, { toValue: 0, duration: 500, useNativeDriver: NATIVE }),
      ]),
    ]).start(({ finished }) => {
      if (finished) goAuthFromLanding();
    });
    // Hard fallback so the funnel never sticks on landing (web Animated quirks)
    setTimeout(goAuthFromLanding, 700);
  };

  const goAuth = () => {
    // Force auth even if animated story state is mid-transition.
    setStoryIndex(STORY_STEPS.length - 1);
    setPhase('auth');
  };

  const nextStory = () => {
    setStoryIndex((i) => {
      if (i >= STORY_STEPS.length - 1) {
        // Defer phase flip so the updater isn't racing the story fade.
        setTimeout(() => setPhase('auth'), 0);
        return i;
      }
      return i + 1;
    });
  };

  const skipStory = () => {
    goAuth();
  };

  const backStory = () => {
    setStoryIndex((i) => Math.max(0, i - 1));
  };

  const enterApp = async (
    displayName: string,
    handle: string,
    contactChannel: AccountState['contactChannel'] = 'email',
    opts?: { username?: string; phone?: string }
  ) => {
    const accountPhone = (opts?.phone || phone).trim();
    const account: AccountState = {
      phone: accountPhone,
      contactsPermission: 'undetermined',
      contactChannel,
      contactHandle: handle,
    };
    updateProfile({
      name: displayName,
      photo: photo || defaultAvatar(displayName),
      location: city.trim(),
      profession: profession.trim(),
      company: company.trim(),
      interests,
      languages: languages.length ? languages : ['English'],
      ...(linkedinHandle ? { linkedinHandle } : {}),
    });
    await AsyncStorage.removeItem('circle.guide.v2');
    await enterFromLanding(account);
    if (opts?.username?.toLowerCase() === 'founder') recognizeFounder();
    // Index: setup-profile → layers-intro → tabs (how-to retired).
    router.replace('/');
  };

  /** Prototype sample matches when API/OpenAI unavailable for anonymous signup. */
  const sampleLinkedInCandidates = (): LinkedInCandidate[] => {
    const fn = firstName.trim() || 'Alex';
    const ln = lastName.trim() || 'Member';
    const role = profession.trim() || 'Professional';
    const slug = `${fn}${ln}`.toLowerCase().replace(/[^a-z0-9]/g, '');
    return [
      {
        id: 'sample-1',
        name: `${fn} ${ln}`,
        profession: role,
        company: 'Sample Co',
        location: city.trim() || 'New York, NY',
        interests: ['Product', 'Networks'],
        languages: ['English'],
        headline: `${role} · Sample Co`,
        photoUrl: '',
        linkedinUrl: `https://www.linkedin.com/in/${slug || 'sample'}`,
        rationale: 'Prototype sample — not a live LinkedIn scrape.',
      },
      {
        id: 'sample-2',
        name: `${fn} ${ln}`,
        profession: role,
        company: 'Circle Labs',
        location: city.trim() || 'San Francisco, CA',
        interests: ['Design', 'Community'],
        languages: ['English'],
        headline: `${role} at Circle Labs`,
        photoUrl: '',
        linkedinUrl: `https://www.linkedin.com/in/${slug || 'sample'}-alt`,
        rationale: 'Prototype sample — pick to auto-fill, then edit.',
      },
    ];
  };

  const applyLinkedInCandidate = (card: LinkedInCandidate) => {
    setPickedId(card.id);
    const parts = card.name.trim().split(/\s+/).filter(Boolean);
    if (parts[0]) setFirstName(parts[0]);
    if (parts.length > 1) setLastName(parts.slice(1).join(' '));
    setProfession(card.profession || card.headline || profession);
    setCompany(card.company || '');
    if (card.location) setCity(card.location);
    setInterests(card.interests || []);
    setLanguages(card.languages?.length ? card.languages : ['English']);
    if (card.photoUrl) setPhoto(card.photoUrl);
    const handle = handleFromLinkedInUrl(card.linkedinUrl || '');
    if (handle) {
      setLinkedinHandle(handle);
      setChannel('linkedin');
      setCredential(linkedInProfileUrl(handle));
    }
    setSignupStep('account');
    setAuthError('');
    showToast('Profile matched — finish account details');
  };

  const runLinkedInLookup = async () => {
    if (lookupBusy) return;
    if (!firstName.trim() || !lastName.trim()) {
      setAuthError('Enter first and last name to search.');
      return;
    }
    if (!profession.trim()) {
      setAuthError('Add your profession to improve matches.');
      return;
    }
    setAuthError('');
    setLookupBusy(true);
    setLookupNote('');
    setCandidates([]);
    setPickedId(null);
    try {
      if (apiEnabled) {
        const res = await api.linkedInLookup({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          profession: profession.trim(),
          location: city.trim() || undefined,
        });
        if (res.ok && (res.candidates || []).length) {
          setCandidates(res.candidates as LinkedInCandidate[]);
          setLookupNote(
            res.warning ||
              'Suggested matches from public knowledge — confirm before saving.'
          );
          return;
        }
        if (res.ok) {
          setLookupNote('No live matches — showing prototype samples.');
        } else {
          setLookupNote(
            `${res.error || 'Lookup unavailable'} — showing prototype samples.`
          );
        }
      } else {
        setLookupNote('API offline — showing prototype samples (not live LinkedIn).');
      }
      setCandidates(sampleLinkedInCandidates());
    } finally {
      setLookupBusy(false);
    }
  };

  const submitAuth = async () => {
    if (busy) return;
    setAuthError('');
    setAuthInfo('');
    setBusy(true);
    try {
      if (authMode === 'signin') {
        const res = await signIn({ phone: email, password });
        if (!res.ok) {
          setAuthError(res.error);
          return;
        }
        await enterApp(
          res.session.name,
          res.session.credential || res.session.email,
          res.session.channel || 'email',
          { username: res.session.username, phone: res.session.phone }
        );
        return;
      }
      if (authMode === 'signup') {
        if (signupStep === 'match') {
          setAuthError('Find your LinkedIn profile first, or skip to account setup.');
          return;
        }
        const fn = firstName.trim();
        const ln = lastName.trim();
        if (fn.length < 1 || ln.length < 1) {
          setAuthError('Enter your first and last name.');
          return;
        }
        if (city.trim().length < 2) {
          setAuthError('Choose a city or state.');
          return;
        }
        if (password.length < 6) {
          setAuthError('Password must be at least 6 characters.');
          return;
        }
        const phoneError = checkPhone(phone);
        if (phoneError) {
          setAuthError(phoneError);
          return;
        }
        const emailError = checkOptionalEmail(signupEmail);
        if (emailError) {
          setAuthError(emailError);
          return;
        }
        const liCred =
          channel === 'linkedin'
            ? credential.trim() || (linkedinHandle ? linkedInProfileUrl(linkedinHandle) : '')
            : credential.trim();
        if (channel !== 'whatsapp' && channel !== 'imessage' && liCred.length < 2) {
          setAuthError('Add how people should reach you.');
          return;
        }
        if (channel === 'linkedin' && liCred) setCredential(liCred);
        const otp = await sendPhoneOtp(phone.trim(), {
          purpose: 'signup',
          email: signupEmail.trim() || undefined,
        });
        if (!otp.ok) {
          setAuthError(otp.error);
          return;
        }
        setOtpIntent('signup');
        setOtpCode('');
        setOtpError('');
        setOtpInfo(
          `Code sent to ${maskPhone(phone)}${signupEmail.trim() ? ' and your email' : ''}.`
        );
        setResendIn(OTP_RESEND_COOLDOWN_SEC);
        setPhase('otp');
        return;
      }
      if (authMode === 'forgot' || authMode === 'otp_login') {
        const phoneError = checkPhone(email);
        if (phoneError) {
          setAuthError(phoneError);
          return;
        }
        const onFileEmail = await findEmailForPhone(email);
        const otp = await sendPhoneOtp(email.trim(), {
          purpose: authMode === 'forgot' ? 'recovery' : 'login',
          email: onFileEmail,
        });
        if (!otp.ok) {
          setAuthError(otp.error);
          return;
        }
        setPhone(email);
        setOtpIntent(authMode === 'forgot' ? 'recovery' : 'login');
        setOtpCode('');
        setOtpError('');
        setOtpInfo(
          `Code sent to ${maskPhone(email)}${onFileEmail ? ' and your email on file' : ''}.`
        );
        setResendIn(OTP_RESEND_COOLDOWN_SEC);
        setPhase('otp');
        return;
      }
    } finally {
      setBusy(false);
    }
  };

  const completeSignupAfterOtp = async () => {
    const fn = firstName.trim();
    const ln = lastName.trim();
    const nextChannel = channel === 'whatsapp' && linkedinHandle ? 'linkedin' : channel;
    const reachCredential =
      nextChannel === 'whatsapp' || nextChannel === 'imessage'
        ? phone.trim()
        : nextChannel === 'linkedin' && linkedinHandle
          ? linkedInProfileUrl(linkedinHandle)
          : credential.trim();
    const res = await signUp({
      firstName: fn,
      lastName: ln,
      password,
      phone: phone.trim(),
      email: signupEmail.trim(),
      channel: nextChannel,
      credential: reachCredential,
      location: city.trim(),
    });
    if (!res.ok) {
      setOtpError(res.error);
      return;
    }
    clearPhoneOtp();
    await enterApp(
      res.session.name,
      res.session.credential || phone.trim(),
      res.session.channel || channel,
      { username: res.session.username, phone: res.session.phone || phone.trim() }
    );
  };

  const submitOtp = async () => {
    if (busy) return;
    setOtpError('');
    setBusy(true);
    try {
      const targetPhone = otpIntent === 'signup' ? phone.trim() : email.trim() || phone.trim();
      const res = await verifyPhoneOtp(targetPhone, otpCode);
      if (!res.ok) {
        setOtpError(res.error);
        return;
      }
      if (otpIntent === 'signup') {
        await completeSignupAfterOtp();
        return;
      }
      const sessionRes = await signInWithPhoneOtp(targetPhone, {
        token: res.token,
        user: res.user,
      });
      if (!sessionRes.ok) {
        setOtpError(sessionRes.error);
        return;
      }
      clearPhoneOtp();
      await enterApp(
        sessionRes.session.name,
        sessionRes.session.credential || sessionRes.session.email,
        sessionRes.session.channel || 'email',
        { username: sessionRes.session.username, phone: sessionRes.session.phone || targetPhone }
      );
    } finally {
      setBusy(false);
    }
  };

  const resendOtp = async () => {
    if (busy || resendIn > 0) return;
    setOtpError('');
    setBusy(true);
    try {
      const targetPhone = otpIntent === 'signup' ? phone.trim() : email.trim() || phone.trim();
      const onFileEmail =
        otpIntent === 'signup' ? signupEmail.trim() || undefined : await findEmailForPhone(targetPhone);
      const otp = await sendPhoneOtp(targetPhone, {
        purpose: otpIntent === 'signup' ? 'signup' : otpIntent === 'recovery' ? 'recovery' : 'login',
        email: onFileEmail,
      });
      if (!otp.ok) {
        setOtpError(otp.error);
        return;
      }
      setOtpCode('');
      setOtpInfo(
        `New code sent to ${maskPhone(targetPhone)}${onFileEmail ? ' and email' : ''}.`
      );
      setResendIn(OTP_RESEND_COOLDOWN_SEC);
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'otp') {
    return (
      <KeyboardAvoidingView
        style={styles.authPage}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? Math.max(insets.top, 12) : 0}
      >
        <ScrollView
          style={styles.authScrollView}
          contentContainerStyle={[
            styles.authScroll,
            { paddingBottom: Math.max(insets.bottom, 16) + 48 },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.authCard}>
            <Logo markOnly size={40} />
            <Text style={styles.authBrand}>CIRCLE</Text>
            <Text style={styles.authTitle}>
              {otpIntent === 'signup' ? 'Verify your phone' : 'Enter your code'}
            </Text>
            <Text style={styles.authSub}>
              Enter the {OTP_LENGTH}-digit code sent to{' '}
              {maskPhone(otpIntent === 'signup' ? phone : email || phone)}.
              {otpIntent !== 'signup'
                ? ' This signs you in — no new password needed.'
                : ' You can’t enter Circle until this number is verified.'}
            </Text>

            <TextInput
              value={otpCode}
              onChangeText={(t) => setOtpCode(t.replace(/[^\d]/g, '').slice(0, OTP_LENGTH))}
              placeholder={`${OTP_LENGTH}-digit code`}
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={OTP_LENGTH}
              style={[styles.input, styles.otpInput]}
              onSubmitEditing={() => void submitOtp()}
            />

            {otpInfo ? <Text style={styles.authInfo}>{otpInfo}</Text> : null}
            {otpError ? <Text style={styles.authError}>{otpError}</Text> : null}

            <Pressable
              onPress={() => void submitOtp()}
              disabled={busy || otpCode.length !== OTP_LENGTH}
              style={({ pressed }) => [
                styles.cta,
                styles.ctaFull,
                (busy || otpCode.length !== OTP_LENGTH) && styles.ctaDisabled,
                pressed && !busy && otpCode.length === OTP_LENGTH && styles.ctaPressed,
              ]}
            >
              <Text style={styles.ctaTxt}>
                {busy ? 'Please wait…' : otpIntent === 'signup' ? 'Verify & continue' : 'Sign in'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void resendOtp()}
              disabled={busy || resendIn > 0}
              style={styles.linkBtn}
            >
              <Text style={[styles.linkTxt, (busy || resendIn > 0) && { opacity: 0.45 }]}>
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                clearPhoneOtp();
                setOtpCode('');
                setOtpError('');
                setOtpInfo('');
                setPhase('auth');
                setAuthMode(otpIntent === 'signup' ? 'signup' : 'signin');
              }}
              style={styles.linkBtn}
            >
              <Text style={styles.linkTxt}>Back to sign up</Text>
            </Pressable>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  if (phase === 'story') {
    const step = STORY_STEPS[storyIndex];
    const isLastStory = storyIndex >= STORY_STEPS.length - 1;
    const stepLabel = `${storyIndex + 1}`;
    return (
      <View
        style={[
          styles.storyPage,
          {
            paddingTop: Math.max(insets.top, 12) + 4,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
          },
        ]}
      >
        <View style={styles.storyColumn}>
          <View style={styles.storyTop}>
            <Text style={styles.storyBrand}>CIRCLE</Text>
            <Pressable
              onPress={skipStory}
              hitSlop={16}
              accessibilityRole="button"
              accessibilityLabel="Skip how it works"
              style={({ pressed }) => [styles.skipHit, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.skipTxt}>Skip</Text>
            </Pressable>
          </View>

          <View style={styles.storyProgress}>
            {STORY_STEPS.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.storySeg,
                  i === storyIndex && styles.storySegOn,
                  i < storyIndex && styles.storySegDone,
                ]}
              />
            ))}
          </View>

          <Animated.View style={[styles.storyBodyBlock, { opacity: storyFade }]}>
            <View style={styles.storyVisual}>
              <View style={styles.storyVisualRing}>
                <Text style={styles.storyGlyph}>{step.glyph}</Text>
              </View>
              <View style={styles.storyStepBadge}>
                <Text style={styles.storyStepNum}>{stepLabel}</Text>
                <Text style={styles.storyStepOf}>/{STORY_STEPS.length}</Text>
              </View>
            </View>

            <View style={styles.storyCopy}>
              <Text style={styles.storyKicker}>How it works</Text>
              <Text style={styles.storyTitle}>{step.title}</Text>
              <Text style={styles.storyBody}>{step.body}</Text>
            </View>
          </Animated.View>

          <View style={styles.storyFooter}>
            {storyIndex > 0 ? (
              <Pressable
                onPress={backStory}
                style={({ pressed }) => [styles.storyBack, pressed && { opacity: 0.75 }]}
                accessibilityRole="button"
              >
                <Text style={styles.storyBackTxt}>Back</Text>
              </Pressable>
            ) : (
              <View style={styles.storyBackSpacer} />
            )}
            <Pressable
              onPress={() => {
                if (isLastStory) goAuth();
                else nextStory();
              }}
              accessibilityRole="button"
              accessibilityLabel={isLastStory ? 'Get started' : 'Next'}
              style={({ pressed }) => [styles.storyNext, pressed && styles.ctaPressed]}
            >
              <Text style={styles.ctaTxt}>{isLastStory ? 'Get started' : 'Next'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (phase === 'auth') {
    const title =
      authMode === 'signin'
        ? 'Sign in'
        : authMode === 'signup'
          ? 'Create account'
          : authMode === 'forgot'
            ? 'Get a sign-in code'
            : 'One-time sign-on';
    const cta =
      authMode === 'signin'
        ? 'Sign in'
        : authMode === 'signup'
          ? 'Create account'
          : 'Send code';

    const credentialHint =
      channel === 'linkedin'
        ? 'LinkedIn profile link'
        : channel === 'whatsapp'
          ? 'WhatsApp number'
          : channel === 'imessage'
            ? 'iMessage number'
            : channel === 'discord'
              ? 'Discord username'
              : 'Email address';

    return (
      <KeyboardAvoidingView
        style={styles.authPage}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? Math.max(insets.top, 12) : 0}
      >
        <ScrollView
          style={styles.authScrollView}
          contentContainerStyle={[
            styles.authScroll,
            { paddingBottom: Math.max(insets.bottom, 16) + 48 },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.authCard}>
          <Logo markOnly size={40} />
          <Text style={styles.authBrand}>Circle</Text>
          <Text style={styles.authTitle}>{title}</Text>
          <Text style={styles.authSub}>
            {authMode === 'forgot'
              ? 'We’ll text a one-time code to your phone (and email if on file). No new password.'
              : authMode === 'otp_login'
                ? 'Sign in with a one-time code to your phone — password optional.'
                : BRAND.tagline}
          </Text>

          {authMode === 'signin' || authMode === 'signup' ? (
            <View style={styles.authTabs}>
              <Pressable
                onPress={() => {
                  setAuthMode('signin');
                  setAuthError('');
                }}
                style={[styles.authTab, authMode === 'signin' && styles.authTabOn]}
              >
                <Text style={[styles.authTabTxt, authMode === 'signin' && styles.authTabTxtOn]}>
                  Sign in
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setAuthMode('signup');
                  setSignupStep('match');
                  setAuthError('');
                }}
                style={[styles.authTab, authMode === 'signup' && styles.authTabOn]}
              >
                <Text style={[styles.authTabTxt, authMode === 'signup' && styles.authTabTxtOn]}>
                  Sign up
                </Text>
              </Pressable>
            </View>
          ) : null}

          {authMode === 'signup' && signupStep === 'match' ? (
            <View style={styles.linkedinFirst}>
              <View style={styles.linkedinFirstHeader}>
                <Ionicons name="logo-linkedin" size={26} color={Colors.accent} />
                <Text style={styles.linkedinFirstTitle}>Find me on LinkedIn</Text>
              </View>
              <Text style={styles.linkedinFirstBody}>
                Enter your name and profession. We’ll suggest matching profiles — pick yours to
                auto-fill. Live search uses the Circle API; otherwise prototype samples appear.
              </Text>
              <View style={styles.nameRow}>
                <TextInput
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="First name"
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="words"
                  style={[styles.input, styles.nameInput]}
                />
                <TextInput
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Last name"
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="words"
                  style={[styles.input, styles.nameInput]}
                />
              </View>
              <TextInput
                value={profession}
                onChangeText={setProfession}
                placeholder="Profession"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="words"
                style={styles.input}
              />
              <Pressable
                onPress={() => void runLinkedInLookup()}
                disabled={lookupBusy}
                style={({ pressed }) => [
                  styles.cta,
                  styles.ctaFull,
                  lookupBusy && styles.ctaDisabled,
                  pressed && !lookupBusy && styles.ctaPressed,
                ]}
              >
                <Text style={styles.ctaTxt}>
                  {lookupBusy ? 'Searching…' : 'Find me on LinkedIn'}
                </Text>
              </Pressable>
              {lookupNote ? <Text style={styles.fieldHint}>{lookupNote}</Text> : null}

              {candidates.length === 1 ? (
                <Text style={styles.matchPrompt}>Is this you?</Text>
              ) : candidates.length > 1 ? (
                <Text style={styles.matchPrompt}>
                  {candidates.length} possible matches — is this you?
                </Text>
              ) : null}

              {candidates.map((card) => {
                const selected = pickedId === card.id;
                const work = [card.profession || card.headline, card.company]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <View key={card.id} style={[styles.matchCard, selected && styles.matchCardOn]}>
                    <View style={styles.matchCardTop}>
                      {card.photoUrl ? (
                        <Image source={{ uri: card.photoUrl }} style={styles.matchPhoto} />
                      ) : (
                        <View style={[styles.matchPhoto, styles.matchPhotoEmpty]}>
                          <Text style={styles.matchPhotoTxt}>
                            {(card.name[0] || '?').toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.matchName} numberOfLines={1}>
                          {card.name}
                        </Text>
                        {work ? (
                          <Text style={styles.matchRole} numberOfLines={1}>
                            {work}
                          </Text>
                        ) : null}
                        {card.location ? (
                          <Text style={styles.matchMeta} numberOfLines={1}>
                            {card.location}
                          </Text>
                        ) : null}
                        {card.rationale ? (
                          <Text style={styles.matchWhy} numberOfLines={2}>
                            {card.rationale}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <Pressable
                      style={styles.matchYes}
                      onPress={() => applyLinkedInCandidate(card)}
                    >
                      <Text style={styles.matchYesTxt}>This is me</Text>
                    </Pressable>
                  </View>
                );
              })}

              <Pressable
                onPress={() => {
                  setSignupStep('account');
                  setAuthError('');
                }}
                style={styles.linkBtn}
              >
                <Text style={styles.linkTxt}>Skip LinkedIn — continue to account</Text>
              </Pressable>
            </View>
          ) : null}

          {authMode === 'signup' && signupStep === 'account' ? (
            <>
              {pickedId ? (
                <Text style={styles.fieldHint}>
                  Matched{linkedinHandle ? ` · ${linkedInProfileUrl(linkedinHandle)}` : ''}
                  {profession ? ` · ${profession}` : ''}
                  {company ? ` @ ${company}` : ''}
                </Text>
              ) : null}
              <TextInput
                value={phone}
                onChangeText={setPhoneMasked}
                placeholder="(555) 000-0000"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                style={[styles.input, styles.phoneInput]}
              />
              <LocationPicker
                value={city}
                onChange={setCity}
                hideLabel
                placeholder="City or state"
                style={{ marginBottom: 0, alignSelf: 'stretch', width: '100%' }}
                inputStyle={styles.input}
              />
              <TextInput
                value={signupEmail}
                onChangeText={setSignupEmail}
                placeholder="Email (optional)"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                style={styles.input}
              />
              <Text style={styles.fieldLabel}>How should people reach you?</Text>
              <View style={styles.channelRow}>
                {(
                  [
                    ['whatsapp', 'WhatsApp'],
                    ['imessage', 'iMessage'],
                    ['email', 'Email'],
                    ['linkedin', 'LinkedIn'],
                    ['discord', 'Discord'],
                  ] as const
                ).map(([key, label]) => (
                  <Pressable
                    key={key}
                    onPress={() => setChannel(key)}
                    style={[styles.channelPill, channel === key && styles.channelPillOn]}
                  >
                    <Text style={[styles.channelTxt, channel === key && styles.channelTxtOn]}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {channel === 'whatsapp' || channel === 'imessage' ? (
                <Text style={styles.fieldHint}>Uses the phone number above.</Text>
              ) : channel === 'linkedin' && linkedinHandle ? (
                <Text style={styles.fieldHint}>Uses your LinkedIn profile link.</Text>
              ) : (
                <TextInput
                  value={credential}
                  onChangeText={setCredential}
                  placeholder={credentialHint}
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="none"
                  keyboardType={channel === 'email' ? 'email-address' : 'default'}
                  style={styles.input}
                />
              )}
              <Pressable
                onPress={() => {
                  setSignupStep('match');
                  setAuthError('');
                }}
                style={styles.linkBtn}
              >
                <Text style={styles.linkTxt}>Back to LinkedIn match</Text>
              </Pressable>
            </>
          ) : null}

          {authMode === 'signin' || authMode === 'forgot' || authMode === 'otp_login' ? (
            <TextInput
              value={email}
              onChangeText={setSignInPhoneMasked}
              placeholder="(555) 000-0000"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              style={[styles.input, styles.phoneInput]}
            />
          ) : null}

          {(authMode === 'signin' || (authMode === 'signup' && signupStep === 'account')) ? (
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={Colors.textMuted}
              secureTextEntry
              style={styles.input}
              onSubmitEditing={authMode === 'signup' ? undefined : () => void submitAuth()}
            />
          ) : null}

          {authError ? <Text style={styles.authError}>{authError}</Text> : null}
          {authInfo ? <Text style={styles.authInfo}>{authInfo}</Text> : null}

          {authMode !== 'signup' || signupStep === 'account' ? (
            <Pressable
              onPress={submitAuth}
              disabled={busy}
              style={({ pressed }) => [
                styles.cta,
                styles.ctaFull,
                busy && styles.ctaDisabled,
                pressed && !busy && styles.ctaPressed,
              ]}
            >
              <Text style={styles.ctaTxt}>{busy ? 'Please wait…' : cta}</Text>
            </Pressable>
          ) : null}

          {authMode === 'signin' ? (
            <>
              <Pressable
                onPress={() => {
                  setAuthMode('forgot');
                  setAuthError('');
                  setAuthInfo('');
                }}
                style={styles.linkBtn}
              >
                <Text style={styles.linkTxt}>Can’t sign in? Get a code</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setAuthMode('otp_login');
                  setAuthError('');
                  setAuthInfo('');
                }}
                style={styles.linkBtn}
              >
                <Text style={styles.linkTxt}>One-time sign-on (OTP)</Text>
              </Pressable>
            </>
          ) : null}

          {authMode === 'forgot' || authMode === 'otp_login' ? (
            <Pressable
              onPress={() => {
                setAuthMode('signin');
                setAuthError('');
                setAuthInfo('');
              }}
              style={styles.linkBtn}
            >
              <Text style={styles.linkTxt}>Back to phone + password</Text>
            </Pressable>
          ) : null}
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.page}>
      <Orbit stage={stage} spin={spin} pulse={pulse} expand={expand} showCore />

      <Animated.View
        pointerEvents={phase === 'landing' ? 'box-none' : 'none'}
        style={[
          styles.landingUi,
          {
            opacity: fadeUi,
            paddingTop: Math.max(insets.top, 24) + 12,
            paddingBottom: Math.max(insets.bottom, 24) + 28,
          },
        ]}
      >
        <View style={styles.landingTop}>
          {Platform.OS === 'web' ? (
            <View style={styles.landingNav}>
              <Pressable
                onPress={() => router.push('/about')}
                style={({ pressed }) => [styles.navPill, pressed && styles.navPillPressed]}
              >
                <Text style={styles.navPillTxt}>About</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ height: 8 }} />
          )}

          <Text style={styles.brandEyebrow}>CIRCLE</Text>
          <Text style={styles.brandTagline}>{BRAND.tagline}</Text>
        </View>

        <View style={styles.landingBottom}>
          <Pressable
            onPress={startEnter}
            style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          >
            <Text style={styles.ctaTxt}>Enter the Circle</Text>
            <Text style={styles.ctaArrow}>→</Text>
          </Pressable>
        </View>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[styles.flash, { opacity: flash }]} />
    </View>
  );
}

function Orbit({
  stage,
  spin,
  pulse,
  expand,
  muted,
  showCore,
  fit,
}: {
  stage: number;
  spin: Animated.Value;
  pulse: Animated.Value;
  expand: Animated.Value;
  muted?: boolean;
  showCore?: boolean;
  fit?: boolean;
}) {
  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const reverse = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-360deg'],
  });
  const breathe = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.035],
  });
  const ringOp = muted
    ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.14, 0.22] })
    : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0.65] });
  const fadeOut = expand.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: muted ? [0.45, 0.3, 0] : [1, 0.7, 0],
  });
  const outerScale = expand.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.85],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.stage,
        fit && styles.stageFit,
        { width: stage, height: stage, opacity: fadeOut },
      ]}
    >
      <Animated.View
        style={[
          styles.ring,
          styles.ringOuter,
          { opacity: ringOp, transform: [{ rotate }, { scale: outerScale }] },
        ]}
      />
      <Animated.View
        style={[
          styles.ring,
          styles.ringMid,
          { opacity: ringOp, transform: [{ rotate: reverse }, { scale: breathe }] },
        ]}
      />
      <Animated.View
        style={[
          styles.ring,
          styles.ringInner,
          { opacity: ringOp, transform: [{ rotate }, { scale: breathe }] },
        ]}
      />

      {NODES.map((n, i) => {
        const rad = (n.angle * Math.PI) / 180;
        const dist = (stage / 2) * n.r;
        const x = Math.cos(rad) * dist;
        const y = Math.sin(rad) * dist;
        const stretch = 1.55 + (i % 4) * 0.08;
        return (
          <Animated.View
            key={i}
            style={[
              styles.node,
              {
                width: n.size,
                height: n.size,
                borderRadius: n.size / 2,
                opacity: muted ? 0.35 : 0.85,
                transform: [
                  {
                    translateX: expand.interpolate({
                      inputRange: [0, 1],
                      outputRange: [x, x * stretch],
                    }),
                  },
                  {
                    translateY: expand.interpolate({
                      inputRange: [0, 1],
                      outputRange: [y, y * stretch],
                    }),
                  },
                  { scale: breathe },
                ],
              },
            ]}
          />
        );
      })}

      {showCore ? (
        <Animated.View
          style={[
            styles.core,
            {
              width: Math.round(stage * 0.42),
              height: Math.round(stage * 0.42),
              borderRadius: Math.round(stage * 0.21),
              transform: [{ scale: breathe }],
            },
          ]}
        >
          <CircleMark size={Math.round(stage * 0.18)} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // ScrollView rejects alignItems/justifyContent on `style` (iOS invariant).
  authPage: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  authScrollView: {
    flex: 1,
  },
  stage: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageFit: {
    top: 0,
    left: 0,
  },
  crestFrame: {
    position: 'relative',
  },
  ring: {
    position: 'absolute',
    borderWidth: 1.35,
    borderRadius: 9999,
  },
  ringOuter: {
    width: '92%',
    height: '92%',
    borderColor: 'rgba(196,165,116,0.32)',
  },
  ringMid: {
    width: '68%',
    height: '68%',
    borderColor: 'rgba(245,236,220,0.16)',
    borderStyle: 'dashed',
  },
  ringInner: {
    width: '52%',
    height: '52%',
    borderColor: 'rgba(196,165,116,0.48)',
  },
  node: {
    position: 'absolute',
    backgroundColor: Colors.accent,
    shadowColor: Colors.accent,
    shadowOpacity: 0.45,
    shadowRadius: 8,
  },
  core: {
    borderWidth: 1.5,
    borderColor: 'rgba(196,165,116,0.55)',
    backgroundColor: 'rgba(28,25,22,0.92)',
    overflow: 'hidden',
    shadowColor: Colors.accent,
    shadowOpacity: 0.28,
    shadowRadius: 24,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTagline: {
    color: Colors.textSecondary,
    fontFamily: Fonts.serif,
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: 0.15,
    textAlign: 'center',
    maxWidth: 300,
    marginTop: -4,
  },
  landingUi: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
    paddingTop: 36,
    paddingBottom: 56,
    paddingHorizontal: 28,
    zIndex: 3,
  },
  landingTop: { alignItems: 'center', paddingTop: 8 },
  landingNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 32,
  },
  navPill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgGlass,
  },
  navPillPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  navPillTxt: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  landingBottom: { alignItems: 'center', gap: 14 },
  demoBtn: { paddingVertical: 8, paddingHorizontal: 12 },
  demoTxt: { color: Colors.textMuted, fontSize: 14, fontWeight: '700' },
  brandEyebrow: {
    color: Colors.text,
    fontFamily: Fonts.wordmarkSemi,
    fontSize: 44,
    letterSpacing: 0.6,
    marginBottom: 10,
    textAlign: 'center',
  },
  cta: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 36,
    paddingVertical: 16,
    borderRadius: 999,
    shadowColor: Colors.accent,
    shadowOpacity: 0.35,
    shadowRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaFull: { alignSelf: 'stretch', marginTop: 8 },
  ctaDisabled: { opacity: 0.35 },
  ctaPressed: { transform: [{ scale: 0.98 }], opacity: 0.92 },
  ctaTxt: {
    color: Colors.bg,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  ctaArrow: {
    color: Colors.bg,
    fontSize: 18,
    fontWeight: '700',
    marginTop: -1,
  },
  flash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(196,165,116,0.22)',
    zIndex: 5,
  },
  storyPage: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: 24,
  },
  storyColumn: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  storyTop: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  storyBrand: {
    color: Colors.text,
    fontFamily: Fonts.wordmarkSemi,
    fontSize: 18,
    letterSpacing: 0.4,
  },
  skipHit: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgCard,
  },
  storyProgress: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  storySeg: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.borderStrong,
  },
  storySegOn: { backgroundColor: Colors.accent },
  storySegDone: { backgroundColor: 'rgba(196,165,116,0.45)' },
  storyBodyBlock: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  storyVisual: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
    minHeight: 168,
  },
  storyVisualRing: {
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1.5,
    borderColor: 'rgba(196,165,116,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyGlyph: {
    color: Colors.accent,
    fontSize: 52,
    fontWeight: '500',
    lineHeight: 58,
  },
  storyStepBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 16,
    gap: 2,
  },
  storyStepNum: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    letterSpacing: -0.5,
  },
  storyStepOf: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansMedium,
    fontSize: 15,
    letterSpacing: 0.2,
  },
  storyCopy: {
    width: '100%',
    paddingHorizontal: 4,
  },
  storyKicker: {
    color: Colors.accent,
    fontFamily: Fonts.sansBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  storyTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    letterSpacing: -0.5,
    lineHeight: 34,
    marginBottom: 10,
  },
  storyBody: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 24,
  },
  storyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingTop: 4,
  },
  storyBack: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  storyBackSpacer: { flex: 1 },
  storyBackTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
  },
  storyNext: {
    flex: 1.55,
    backgroundColor: Colors.accent,
    paddingVertical: 15,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansBold,
    fontSize: 14,
  },
  authScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
  },
  authCard: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.xl,
    padding: 28,
    gap: 12,
    alignItems: 'center',
    zIndex: 2,
  },
  authMark: { width: 48, height: 48, borderRadius: 24, marginBottom: 4 },
  authBrand: {
    color: Colors.text,
    fontFamily: Fonts.wordmarkSemi,
    letterSpacing: 0.4,
    fontSize: 16,
  },
  linkedinFirst: {
    alignSelf: 'stretch',
    gap: 10,
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(196,165,116,0.45)',
    backgroundColor: Colors.accentSoft,
  },
  linkedinFirstHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  linkedinFirstTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 18,
    letterSpacing: -0.2,
  },
  linkedinFirstBody: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  matchPrompt: {
    alignSelf: 'stretch',
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
    marginTop: 4,
  },
  matchCard: {
    alignSelf: 'stretch',
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    padding: 12,
    gap: 10,
  },
  matchCardOn: {
    borderColor: 'rgba(196,165,116,0.65)',
    backgroundColor: Colors.accentSoft,
  },
  matchCardTop: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  matchPhoto: { width: 48, height: 48, borderRadius: 24 },
  matchPhotoEmpty: {
    backgroundColor: Colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchPhotoTxt: { color: Colors.accent, fontFamily: Fonts.sansSemi, fontSize: 16 },
  matchName: { color: Colors.text, fontFamily: Fonts.sansSemi, fontSize: 15 },
  matchRole: { color: Colors.textSecondary, fontSize: 13, marginTop: 2 },
  matchMeta: { color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  matchWhy: { color: Colors.textMuted, fontSize: 11, marginTop: 4, lineHeight: 15 },
  matchYes: {
    alignSelf: 'stretch',
    backgroundColor: Colors.accent,
    borderRadius: Radii.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  matchYesTxt: { color: Colors.bg, fontFamily: Fonts.sansSemi, fontSize: 14 },
  authTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 26,
    marginTop: 4,
  },
  authSub: {
    color: Colors.textMuted,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 8,
  },
  authTabs: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    gap: 8,
    marginBottom: 4,
  },
  authTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  authTabOn: {
    borderColor: 'rgba(196,165,116,0.5)',
    backgroundColor: Colors.accentSoft,
  },
  authTabTxt: { color: Colors.textMuted, fontWeight: '700', fontSize: 13 },
  authTabTxtOn: { color: Colors.accent },
  nameRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  nameInput: { flex: 1 },
  fieldLabel: {
    alignSelf: 'stretch',
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: 4,
  },
  fieldHint: {
    alignSelf: 'stretch',
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  channelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch' },
  channelPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  channelPillOn: {
    borderColor: 'rgba(196,165,116,0.55)',
    backgroundColor: Colors.accentSoft,
  },
  channelTxt: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  channelTxtOn: { color: Colors.accent },
  input: {
    alignSelf: 'stretch',
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: Colors.text,
    fontSize: 16,
  },
  phoneInput: {
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  authError: {
    alignSelf: 'stretch',
    color: Colors.danger,
    fontSize: 13,
    lineHeight: 18,
  },
  authInfo: {
    alignSelf: 'stretch',
    color: Colors.accent,
    fontSize: 12,
    lineHeight: 18,
  },
  otpInput: {
    textAlign: 'center',
    letterSpacing: 8,
    fontSize: 22,
    fontWeight: '700',
  },
  linkBtn: { marginTop: 4, paddingVertical: 6 },
  linkTxt: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
});
