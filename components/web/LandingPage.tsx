import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
import { Ionicons } from '@expo/vector-icons';
import { LocationPicker } from '@/components/LocationPicker';
import { PhoneField } from '@/components/PhoneField';
import { OtpDigitBoxes } from '@/components/OtpDigitBoxes';
import { MagneticButton, PillGlide } from '@/components/motionPrimitives';
import { Colors, Fonts, Radii } from '@/constants/theme';
import {
  PASSWORD_REQUIREMENTS,
  passwordChecks,
  passwordMeetsPolicy,
  passwordPolicyError,
} from '@/lib/passwordPolicy';
import {
  getApiToken,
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
  maskPhone,
  sendPhoneOtp,
  verifyPhoneOtp,
} from '@/lib/phoneOtp';
import { defaultAvatar } from '@/constants/mockData';
import { LIMITS } from '@/lib/inputLimits';
import { api } from '@/lib/api';

import { CircleMark, Logo } from '@/components/Logo';
import { BRAND } from '@/lib/brand';
/** Native driver is flaky for multi-prop web animations — callbacks never fire. */
const NATIVE = Platform.OS !== 'web';

type Phase = 'landing' | 'story' | 'auth' | 'otp';
/** Primary: phone + password. Recovery + one-time sign-on: OTP (no password-reset form). */
type AuthMode = 'signin' | 'signup' | 'forgot' | 'otp_login';
type OtpIntent = 'signup' | 'recovery' | 'login';
/** Sit on the three ring radii (diameter 46 / 68 / 88 → r 0.46 / 0.68 / 0.88). */
const NODES: { angle: number; r: number; size: number; kind: 'fill' | 'ring' }[] = [
  { angle: 18, r: 0.46, size: 7, kind: 'fill' },
  { angle: 78, r: 0.46, size: 6, kind: 'ring' },
  { angle: 142, r: 0.46, size: 8, kind: 'fill' },
  { angle: 208, r: 0.46, size: 6, kind: 'fill' },
  { angle: 274, r: 0.46, size: 7, kind: 'ring' },
  { angle: 328, r: 0.46, size: 6, kind: 'fill' },
  { angle: 8, r: 0.68, size: 6, kind: 'ring' },
  { angle: 52, r: 0.68, size: 7, kind: 'fill' },
  { angle: 96, r: 0.68, size: 5, kind: 'fill' },
  { angle: 148, r: 0.68, size: 7, kind: 'ring' },
  { angle: 196, r: 0.68, size: 6, kind: 'fill' },
  { angle: 244, r: 0.68, size: 5, kind: 'ring' },
  { angle: 292, r: 0.68, size: 7, kind: 'fill' },
  { angle: 336, r: 0.68, size: 5, kind: 'fill' },
  { angle: 28, r: 0.88, size: 4, kind: 'ring' },
  { angle: 64, r: 0.88, size: 5, kind: 'fill' },
  { angle: 108, r: 0.88, size: 4, kind: 'fill' },
  { angle: 154, r: 0.88, size: 5, kind: 'ring' },
  { angle: 198, r: 0.88, size: 4, kind: 'fill' },
  { angle: 242, r: 0.88, size: 5, kind: 'ring' },
  { angle: 286, r: 0.88, size: 4, kind: 'fill' },
  { angle: 332, r: 0.88, size: 5, kind: 'fill' },
];

const STORY_STEPS = [
  {
    title: 'See who you can reach',
    body: 'Your people sit on an orbit — by role, not a feed. Tap anyone to browse who they know.',
    glyph: '◎',
  },
  {
    title: 'Build your profile',
    body: 'Add a photo, hometown, languages, interests.',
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
  const { enterFromLanding, enterReturningUser, recognizeFounder, updateProfile } =
    useApp();
  const [phase, setPhase] = useState<Phase>('landing');
  const [storyIndex, setStoryIndex] = useState(0);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [profession] = useState('');
  const [company] = useState('');
  const [photo] = useState('');
  const [interests] = useState<string[]>([]);
  const [languages] = useState<string[]>([]);
  const [phone, setPhone] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [city, setCity] = useState('');
  /** Sign-in / OTP identifier — phone only. */
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authInfo, setAuthInfo] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [otpInfo, setOtpInfo] = useState('');
  const [otpIntent, setOtpIntent] = useState<OtpIntent>('signup');
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const entering = useRef(false);

  // Capture in-app invite query: ?join=<code>
  useEffect(() => {
    void (async () => {
      const { captureJoinQueryFromWindow, stashPendingJoin } = await import('@/lib/pendingJoin');
      const code = captureJoinQueryFromWindow();
      if (code) await stashPendingJoin(code);
    })();
  }, []);

  const [spin] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const [expand] = useState(() => new Animated.Value(0));
  const [fadeUi] = useState(() => new Animated.Value(1));
  const [flash] = useState(() => new Animated.Value(0));
  const [storyFade] = useState(() => new Animated.Value(1));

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
        duration: 78000,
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
    _handle: string,
    _contactChannel: AccountState['contactChannel'] = 'mycircle',
    opts?: { username?: string; phone?: string; returning?: boolean }
  ) => {
    const accountPhone = (opts?.phone || phone).trim();
    const account: AccountState = {
      phone: accountPhone,
      contactsPermission: 'undetermined',
      contactChannel: 'mycircle',
      contactHandle: '',
    };
    if (opts?.returning) {
      // Returning sign-in: never overwrite the saved photo with an empty/default avatar.
      updateProfile({ name: displayName });
      // Skip make-this-you + Known/Circle explainer.
      await enterReturningUser(account);
      try {
        const token = await getApiToken();
        if (token) {
          const me = await api.me(token);
          if (me.ok && me.profile) {
            const pr = me.profile;
            const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
            const list = (v: unknown) =>
              Array.isArray(v) && v.length ? (v as string[]) : undefined;
            updateProfile({
              name: str(pr.name) || displayName,
              ...(str(pr.photo) ? { photo: str(pr.photo) } : {}),
              ...(str(pr.location) ? { location: str(pr.location) } : {}),
              ...(str(pr.profession) ? { profession: str(pr.profession) } : {}),
              ...(str(pr.company) ? { company: str(pr.company) } : {}),
              ...(str(pr.pronouns) ? { pronouns: str(pr.pronouns) } : {}),
              ...(list(pr.interests) ? { interests: list(pr.interests) } : {}),
              ...(list(pr.languages) ? { languages: list(pr.languages) } : {}),
              ...(str(pr.linkedinHandle) || str(pr.linkedin_handle)
                ? { linkedinHandle: str(pr.linkedinHandle) || str(pr.linkedin_handle)! }
                : {}),
            });
            // Privacy hydrates via AppContext boot from /me; returning path still updates profile photo.
          }
        }
      } catch {
        // Hydrate is best-effort; local profile stays as-is.
      }
    } else {
      // Name + city only — profession/company wait for setup-profile so we
      // never toast “Profession is required” right after OTP.
      const cityTrim = city.trim();
      updateProfile({
        name: displayName,
        photo: photo || defaultAvatar(displayName),
        ...(cityTrim ? { location: cityTrim } : {}),
        languages: languages.length ? languages : ['English'],
      });
      await AsyncStorage.removeItem('circle.guide.v2');
      await enterFromLanding(account);
    }
    if (opts?.username?.toLowerCase() === 'founder') recognizeFounder();
    // Index routes: first-time → setup-profile; returning → tabs.
    router.replace('/');
  };

  const submitAuth = async () => {
    if (busy) return;
    setAuthError('');
    setAuthInfo('');
    setBusy(true);
    try {
      if (authMode === 'signin') {
        const phoneError = checkPhone(email);
        if (phoneError) {
          setAuthError(phoneError);
          return;
        }
        const res = await signIn({ phone: email, password });
        if (!res.ok) {
          setAuthError(res.error);
          return;
        }
        await enterApp(
          res.session.name,
          res.session.credential || res.session.email,
          res.session.channel || 'mycircle',
          { username: res.session.username, phone: res.session.phone, returning: true }
        );
        return;
      }
      if (authMode === 'signup') {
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
        const passwordError = passwordPolicyError(password);
        if (passwordError) {
          setAuthError(passwordError);
          return;
        }
        if (password !== confirmPassword) {
          setAuthError('Those passwords don’t match.');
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
        setOtpInfo('');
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
          purpose: 'login',
          email: onFileEmail,
        });
        if (!otp.ok) {
          setAuthError(otp.error);
          return;
        }
        setPhone(email);
        setOtpIntent('login');
        setOtpCode('');
        setOtpError('');
        setOtpInfo('');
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
    const res = await signUp({
      firstName: fn,
      lastName: ln,
      password,
      phone: phone.trim(),
      email: signupEmail.trim(),
      channel: 'mycircle',
      credential: '',
      location: city.trim(),
    });
    if (!res.ok) {
      setOtpError(res.error);
      return;
    }
    clearPhoneOtp();
    await enterApp(res.session.name, '', 'mycircle', {
      username: res.session.username,
      phone: res.session.phone || phone.trim(),
    });
  };

  const submitOtp = async (codeOverride?: string) => {
    if (busy) return;
    const code = (codeOverride ?? otpCode).replace(/[^\d]/g, '').slice(0, OTP_LENGTH);
    if (code.length !== OTP_LENGTH) return;
    setOtpCode(code);
    setOtpError('');
    setBusy(true);
    try {
      const targetPhone = otpIntent === 'signup' ? phone.trim() : email.trim() || phone.trim();
      const res = await verifyPhoneOtp(targetPhone, code);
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
        sessionRes.session.channel || 'mycircle',
        {
          username: sessionRes.session.username,
          phone: sessionRes.session.phone || targetPhone,
          returning: true,
        }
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
        purpose: otpIntent === 'signup' ? 'signup' : 'login',
        email: onFileEmail,
      });
      if (!otp.ok) {
        setOtpError(otp.error);
        return;
      }
      setOtpCode('');
      setOtpInfo('New code sent.');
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
              {otpIntent === 'signup' ? 'Verify phone' : 'Enter code'}
            </Text>
            <Text style={styles.authSub}>
              Code sent to {maskPhone(otpIntent === 'signup' ? phone : email || phone)}.
            </Text>

            <OtpDigitBoxes
              length={OTP_LENGTH}
              value={otpCode}
              onChange={setOtpCode}
              autoFocus
              onComplete={(code) => void submitOtp(code)}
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
              <Text style={styles.linkTxt}>
                {otpIntent === 'signup' ? 'Back to sign up' : 'Back to sign in'}
              </Text>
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
            authMode === 'signup' && styles.authScrollSignup,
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
              ? 'We’ll text a one-time code to your phone. No new password.'
              : authMode === 'otp_login'
                ? 'Sign in with a one-time code to your phone — password optional.'
                : authMode === 'signup'
                  ? 'A private circle, starting with people you already know.'
                  : BRAND.tagline}
          </Text>

          {authMode === 'signin' || authMode === 'signup' ? (
            <PillGlide
              style={styles.authPill}
              items={[
                { key: 'signin', label: 'Sign in' },
                { key: 'signup', label: 'Sign up' },
              ]}
              value={authMode}
              onChange={(next) => {
                setAuthMode(next);
                setAuthError('');
                setAuthInfo('');
                if (next === 'signin') setConfirmPassword('');
                setPasswordVisible(false);
              }}
            />
          ) : null}

          {authMode === 'signup' ? (
            <View style={styles.form}>
              <View style={styles.nameRow}>
                <View style={styles.nameCol}>
                  <Text style={styles.fieldLabel}>First name</Text>
                  <TextInput
                    value={firstName}
                    onChangeText={(t) => setFirstName(t.slice(0, LIMITS.firstName))}
                    placeholder="First name"
                    placeholderTextColor={Colors.textMuted}
                    autoCapitalize="words"
                    autoComplete="given-name"
                    textContentType="givenName"
                    maxLength={LIMITS.firstName}
                    style={styles.input}
                  />
                  {firstName.length > 0 && firstName.trim().length < 1 ? (
                    <Text style={styles.fieldLiveError}>Enter your first name.</Text>
                  ) : null}
                </View>
                <View style={styles.nameCol}>
                  <Text style={styles.fieldLabel}>Last name</Text>
                  <TextInput
                    value={lastName}
                    onChangeText={(t) => setLastName(t.slice(0, LIMITS.lastName))}
                    placeholder="Last name"
                    placeholderTextColor={Colors.textMuted}
                    autoCapitalize="words"
                    autoComplete="family-name"
                    textContentType="familyName"
                    maxLength={LIMITS.lastName}
                    style={styles.input}
                  />
                  {lastName.length > 0 && lastName.trim().length < 1 ? (
                    <Text style={styles.fieldLiveError}>Enter your last name.</Text>
                  ) : null}
                </View>
              </View>
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Phone</Text>
                <PhoneField value={phone} onChange={setPhone} />
                {phone.trim().length > 0 && checkPhone(phone) ? (
                  <Text style={styles.fieldLiveError}>{checkPhone(phone)}</Text>
                ) : null}
              </View>
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>City</Text>
                <LocationPicker
                  value={city}
                  onChange={setCity}
                  hideLabel
                  placeholder="City or state"
                  style={{ marginBottom: 0, alignSelf: 'stretch', width: '100%' }}
                  inputStyle={styles.input}
                />
                {city.length > 0 && city.trim().length < 2 ? (
                  <Text style={styles.fieldLiveError}>Choose a city or state.</Text>
                ) : null}
              </View>
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Email</Text>
                <TextInput
                  value={signupEmail}
                  onChangeText={(t) => setSignupEmail(t.slice(0, LIMITS.email))}
                  placeholder="Optional"
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType="emailAddress"
                  maxLength={LIMITS.email}
                  style={styles.input}
                />
                {signupEmail.trim().length > 0 && checkOptionalEmail(signupEmail) ? (
                  <Text style={styles.fieldLiveError}>{checkOptionalEmail(signupEmail)}</Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {authMode === 'signin' || authMode === 'forgot' || authMode === 'otp_login' ? (
            <View style={styles.field}>
              <PhoneField value={email} onChange={setEmail} />
              {email.trim().length > 0 && checkPhone(email) ? (
                <Text style={styles.fieldLiveError}>{checkPhone(email)}</Text>
              ) : null}
            </View>
          ) : null}

          {(authMode === 'signin' || authMode === 'signup') ? (
            <View style={styles.form}>
              {authMode === 'signup' ? <Text style={styles.fieldLabel}>Password</Text> : null}
              <View style={styles.passwordWrap}>
                <TextInput
                  value={password}
                  onChangeText={(t) => setPassword(t.slice(0, LIMITS.password))}
                  placeholder="Password"
                  placeholderTextColor={Colors.textMuted}
                  secureTextEntry={!passwordVisible}
                  autoComplete={authMode === 'signup' ? 'new-password' : 'password'}
                  textContentType={authMode === 'signup' ? 'newPassword' : 'password'}
                  passwordRules={
                    authMode === 'signup'
                      ? 'minlength: 13; maxlength: 23; required: special;'
                      : undefined
                  }
                  maxLength={LIMITS.password}
                  style={[styles.input, styles.passwordInput]}
                  onSubmitEditing={authMode === 'signup' ? undefined : () => void submitAuth()}
                />
                <Pressable
                  onPress={() => setPasswordVisible((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
                  style={styles.passwordEye}
                  hitSlop={8}
                >
                  <Ionicons
                    name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={Colors.textSecondary}
                  />
                </Pressable>
              </View>
              {authMode === 'signup' ? (
                <>
                  <View style={styles.pwChecklist}>
                    {PASSWORD_REQUIREMENTS.map((req) => {
                      const checks = passwordChecks(password);
                      const met = checks[req.key];
                      const show = password.length > 0;
                      return (
                        <View key={req.key} style={styles.pwCheckRow}>
                          <Ionicons
                            name={met ? 'checkmark-circle' : 'ellipse-outline'}
                            size={14}
                            color={met ? Colors.success : Colors.textMuted}
                          />
                          <Text
                            style={[
                              styles.pwCheckTxt,
                              show && met && styles.pwCheckTxtMet,
                              show && !met && styles.pwCheckTxtMiss,
                            ]}
                          >
                            {req.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                  <Text style={styles.fieldLabel}>Confirm password</Text>
                  <View style={styles.passwordWrap}>
                    <TextInput
                      value={confirmPassword}
                      onChangeText={(t) => setConfirmPassword(t.slice(0, LIMITS.password))}
                      placeholder="Confirm password"
                      placeholderTextColor={Colors.textMuted}
                      secureTextEntry={!passwordVisible}
                      autoComplete="new-password"
                      textContentType="newPassword"
                      maxLength={LIMITS.password}
                      style={[styles.input, styles.passwordInput]}
                    />
                  </View>
                  {confirmPassword.length > 0 && confirmPassword !== password ? (
                    <Text style={styles.fieldLiveError}>Those passwords don’t match.</Text>
                  ) : null}
                  {password.length > 0 && !passwordMeetsPolicy(password) ? (
                    <Text style={styles.fieldLiveError}>{passwordPolicyError(password)}</Text>
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}

          {authError ? <Text style={styles.authError}>{authError}</Text> : null}
          {authInfo ? <Text style={styles.authInfo}>{authInfo}</Text> : null}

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

          {authMode === 'signup' ? (
            <Text style={styles.legalLine}>
              By creating an account you agree to our{' '}
              <Text style={styles.legalLink} onPress={() => router.push('/terms')}>
                Terms
              </Text>{' '}
              and{' '}
              <Text style={styles.legalLink} onPress={() => router.push('/privacy')}>
                Privacy Policy
              </Text>
              .
            </Text>
          ) : null}

          {authMode === 'signin' ? (
            <Pressable
              onPress={() => {
                setAuthMode('otp_login');
                setAuthError('');
                setAuthInfo('');
              }}
              style={styles.linkBtn}
            >
              <Text style={styles.linkTxt}>Log in using one-time OTP</Text>
            </Pressable>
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
              <Text style={styles.linkTxt}>Back to sign in</Text>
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
          <MagneticButton
            onPress={startEnter}
            accessibilityLabel="Enter the Circle"
            style={styles.cta}
          >
            <View style={styles.ctaInner}>
              <Text style={styles.ctaTxt}>Enter the Circle</Text>
              <Text style={styles.ctaArrow}>→</Text>
            </View>
          </MagneticButton>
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
        const stretch = 1.45 + (i % 5) * 0.04;
        const hollow = n.kind === 'ring';
        return (
          <Animated.View
            key={i}
            style={[
              styles.node,
              hollow ? styles.nodeRing : styles.nodeFill,
              {
                width: n.size,
                height: n.size,
                borderRadius: n.size / 2,
                opacity: muted ? 0.22 : hollow ? 0.55 : 0.78,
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
              width: Math.round(stage * 0.28),
              height: Math.round(stage * 0.28),
              borderRadius: Math.round(stage * 0.14),
              transform: [{ scale: breathe }],
            },
          ]}
        >
          <CircleMark size={Math.round(stage * 0.16)} />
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
    borderWidth: 0.85,
    borderRadius: 9999,
  },
  ringOuter: {
    width: '88%',
    height: '88%',
    borderColor: 'rgba(214,180,119,0.22)',
  },
  ringMid: {
    width: '68%',
    height: '68%',
    borderColor: 'rgba(245,236,220,0.14)',
    borderStyle: 'dashed',
  },
  ringInner: {
    width: '46%',
    height: '46%',
    borderColor: 'rgba(214,180,119,0.38)',
  },
  node: {
    position: 'absolute',
  },
  nodeFill: {
    backgroundColor: '#E8D7B8',
    shadowColor: '#D6B477',
    shadowOpacity: 0.22,
    shadowRadius: 5,
  },
  nodeRing: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.7)',
  },
  core: {
    backgroundColor: 'transparent',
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
    shadowOffset: { width: 0, height: 8 },
  },
  ctaInner: {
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
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    letterSpacing: 0,
  },
  ctaArrow: {
    color: Colors.bg,
    fontSize: 18,
    fontWeight: '700',
    marginTop: -1,
  },
  flash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(214,180,119,0.22)',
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
  storySegDone: { backgroundColor: 'rgba(214,180,119,0.45)' },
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
    borderColor: 'rgba(214,180,119,0.45)',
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
  authScrollSignup: {
    justifyContent: 'flex-start',
    paddingTop: 24,
  },
  authCard: {
    width: '100%',
    overflow: 'visible',
    maxWidth: 440,
    backgroundColor: '#12100E',
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.22)',
    borderRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 26,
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
  authTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    letterSpacing: -0.4,
    marginTop: 2,
  },
  authSub: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 6,
    maxWidth: 300,
  },
  authPill: {
    alignSelf: 'stretch',
    marginBottom: 6,
  },
  form: { alignSelf: 'stretch', gap: 8 },
  field: { alignSelf: 'stretch', gap: 6 },
  nameRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  nameCol: { flex: 1, gap: 6 },
  nameInput: { flex: 1 },
  fieldLabel: {
    alignSelf: 'stretch',
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 0.3,
  },
  fieldHint: {
    alignSelf: 'stretch',
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  fieldLiveError: {
    alignSelf: 'stretch',
    color: Colors.danger,
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  pwChecklist: {
    alignSelf: 'stretch',
    gap: 6,
    marginTop: 2,
    marginBottom: 4,
  },
  pwCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pwCheckTxt: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 16,
  },
  pwCheckTxtMet: { color: Colors.success },
  pwCheckTxtMiss: { color: Colors.textSecondary },
  input: {
    alignSelf: 'stretch',
    backgroundColor: '#0C0B0A',
    borderWidth: 1,
    borderColor: 'rgba(244, 240, 232, 0.1)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: Colors.text,
    fontFamily: Fonts.sans,
    fontSize: 16,
  },
  passwordWrap: {
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 46,
  },
  passwordEye: {
    position: 'absolute',
    right: 12,
    height: 44,
    justifyContent: 'center',
  },
  phoneInput: {
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  legalLine: {
    alignSelf: 'stretch',
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 12,
  },
  legalLink: { color: Colors.accent, fontWeight: '700' },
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
  linkBtn: { marginTop: 4, paddingVertical: 6 },
  linkTxt: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
});
