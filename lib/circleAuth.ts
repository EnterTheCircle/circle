import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, apiEnabled } from './api';
import { passwordPolicyError } from './passwordPolicy';
import { toE164 } from './phoneFormat';

/**
 * Circle auth — uses Render API when EXPO_PUBLIC_API_URL is set,
 * otherwise local AsyncStorage (offline / demo).
 */

const USERS_KEY = 'circle.auth.users.v1';
const SESSION_KEY = 'circle.auth.session.v1';
const TOKEN_KEY = 'circle.auth.token.v1';
const RESETS_KEY = 'circle.auth.resets.v1';

export type CircleChannel = 'mycircle' | 'whatsapp' | 'email' | 'imessage' | 'discord' | 'linkedin';

export type CircleUser = {
  id: string;
  email: string;
  name: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  channel?: CircleChannel;
  credential?: string;
  passwordHash: string;
  createdAt: string;
};

export type CircleSession = {
  userId: string;
  email: string;
  name: string;
  username?: string;
  phone?: string;
  channel?: CircleChannel;
  credential?: string;
  token?: string;
};

type ResetRecord = { email: string; token: string; expiresAt: number };

function toHex(b: number) {
  return b.toString(16).padStart(2, '0');
}

async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map(toHex).join('');
  }
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (Math.imul(31, h) + input.charCodeAt(i)) | 0;
  return `x${Math.abs(h)}`;
}

async function hashPassword(password: string, salt: string) {
  return sha256(`${salt}:${password}`);
}

async function ensureFounderUser(users: CircleUser[]): Promise<CircleUser[]> {
  const { FOUNDER } = await import('@/lib/founder');
  const phone = FOUNDER.phone;
  // Remove legacy username "founder" accounts and duplicate phones.
  let next = users.filter(
    (u) =>
      (u.username || '').toLowerCase() !== 'founder' &&
      normalizePhoneDigits(u.phone || '') !== phone
  );
  const exists = next.some((u) => u.id === FOUNDER.id);
  if (exists) return next;
  const id = FOUNDER.id;
  // Placeholder hash — first login should use OTP one-time sign-on.
  const passwordHash = await hashPassword(`set-via-otp-${phone}`, id);
  next = [
    {
      id,
      email: 'surya@circle.local',
      name: FOUNDER.name,
      username: 'suryakanna',
      firstName: FOUNDER.firstName,
      lastName: FOUNDER.lastName,
      phone,
      channel: 'imessage',
      credential: phone,
      passwordHash,
      createdAt: new Date().toISOString(),
    },
    ...next,
  ];
  await saveUsers(next);
  return next;
}

async function loadUsers(): Promise<CircleUser[]> {
  try {
    const raw = await AsyncStorage.getItem(USERS_KEY);
    const users = raw ? (JSON.parse(raw) as CircleUser[]) : [];
    return ensureFounderUser(users);
  } catch {
    return ensureFounderUser([]);
  }
}

async function saveUsers(users: CircleUser[]) {
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export async function getApiToken(): Promise<string | null> {
  try {
    const stored = (await AsyncStorage.getItem(TOKEN_KEY)) || '';
    if (stored) return stored;
    // Older sessions kept the API token on the session record.
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as CircleSession;
    const legacy = typeof session?.token === 'string' ? session.token.trim() : '';
    if (!legacy) return null;
    await setApiToken(legacy);
    return legacy;
  } catch {
    return null;
  }
}

async function setApiToken(token: string | null) {
  if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
  else await AsyncStorage.removeItem(TOKEN_KEY);
}

export async function getSession(): Promise<CircleSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as CircleSession;
    const token = await getApiToken();
    return token ? { ...session, token } : session;
  } catch {
    return null;
  }
}

async function setSession(session: CircleSession | null) {
  if (session) {
    const { token, ...rest } = session;
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(rest));
    if (token) await setApiToken(token);
  } else {
    await AsyncStorage.removeItem(SESSION_KEY);
    await setApiToken(null);
  }
}

/** Digits only; valid mobile/landline length (E.164-ish). */
export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

export function checkPhone(raw: string): string | null {
  const e164 = toE164(raw);
  const digits = normalizePhoneDigits(e164 || raw);
  if (!e164 || digits.length < 10 || digits.length > 15) {
    return 'Enter a valid phone number.';
  }
  if (e164.startsWith('+91') && !/^\+91[6-9]\d{9}$/.test(e164)) {
    return 'Enter a valid Indian mobile number.';
  }
  return null;
}

/** Empty is fine (optional). Only validates when the user typed something. */
export function checkOptionalEmail(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'Enter a valid email address, or leave it blank.';
  }
  return null;
}

/** Hidden account handle — not shown on the signup form. */
export function suggestUsername(firstName: string, lastName: string, phone: string): string {
  const base =
    `${firstName}${lastName}`
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 12) || 'member';
  const tail = normalizePhoneDigits(phone).slice(-4) || '0000';
  const candidate = `${base}${tail}`.slice(0, 20);
  return candidate.length >= 3 ? candidate : `user${tail}`;
}

function checkCredential(channel: CircleChannel, raw: string): string | null {
  if (channel === 'mycircle') return null;
  const value = raw.trim();
  if (channel === 'whatsapp' || channel === 'imessage') {
    if (normalizePhoneDigits(value).length < 10) return 'Enter a phone number.';
    return null;
  }
  if (channel === 'email') {
    if (!value.includes('@') || value.length < 5) return 'Enter the email they should use.';
    return null;
  }
  if (value.replace(/^@/, '').length < 2) return 'Enter a Discord username.';
  return null;
}

function sessionFromApiUser(user: Record<string, string>, token: string): CircleSession {
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    username: user.username,
    phone: user.phone,
    channel: 'mycircle',
    credential: '',
    token,
  };
}

export async function signUp(input: {
  firstName: string;
  lastName: string;
  /** Optional — auto-generated from name + phone when omitted. */
  username?: string;
  password: string;
  phone: string;
  /** Optional contact email — not required to create an account. */
  email?: string;
  channel: CircleChannel;
  credential: string;
  location?: string;
}): Promise<{ ok: true; session: CircleSession } | { ok: false; error: string }> {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const phoneRaw = toE164(input.phone) || input.phone.trim();
  const phoneDigits = normalizePhoneDigits(phoneRaw);
  const password = input.password;
  // Product: Circle Pulse only — ignore any off-app channel from the client.
  const channel: CircleChannel = 'mycircle';
  const credential = '';
  const location = (input.location || '').trim();
  const optionalEmail = (input.email || '').trim().toLowerCase();
  const name = `${firstName} ${lastName}`.trim();
  let username = (input.username || '').trim().toLowerCase().replace(/^@/, '');
  if (!username) username = suggestUsername(firstName, lastName, phoneRaw);

  if (firstName.length < 1 || lastName.length < 1) {
    return { ok: false, error: 'Enter your first and last name.' };
  }
  const phoneError = checkPhone(phoneRaw);
  if (phoneError) return { ok: false, error: phoneError };
  const emailError = checkOptionalEmail(optionalEmail);
  if (emailError) return { ok: false, error: emailError };
  if (!/^[a-z0-9._]{3,20}$/.test(username)) {
    username = `m${phoneDigits.slice(-8)}`.slice(0, 20);
  }
  const passwordError = passwordPolicyError(password);
  if (passwordError) return { ok: false, error: passwordError };
  const credentialError = checkCredential(channel, credential);
  if (credentialError) return { ok: false, error: credentialError };

  if (apiEnabled) {
    let visitorId = '';
    try {
      const { getVisitorId } = await import('./analytics');
      visitorId = await getVisitorId();
    } catch {
      visitorId = '';
    }
    const res = await api.signup({
      firstName,
      lastName,
      username,
      password,
      phone: phoneRaw,
      email: optionalEmail,
      channel,
      credential,
      location: location || 'Unknown',
      visitorId,
    });
    if (!res.ok) return { ok: false, error: res.error };
    const session = sessionFromApiUser({ ...res.user, phone: res.user.phone || phoneRaw }, res.token);
    await setSession(session);
    return { ok: true, session };
  }

  const users = await loadUsers();
  const existingIdx = users.findIndex(
    (u) =>
      normalizePhoneDigits(u.phone || '') === phoneDigits ||
      (u.username || '').toLowerCase() === username
  );
  if (existingIdx >= 0) {
    const existing = users[existingIdx];
    const okHash = (await hashPassword(password, existing.id)) === existing.passwordHash;
    if (!okHash) {
      return {
        ok: false,
        error: 'An account with this phone already exists. Sign in or use a one-time code.',
      };
    }
    const session: CircleSession = {
      userId: existing.id,
      email: existing.email,
      name: existing.name,
      username: existing.username,
      phone: existing.phone || phoneRaw,
      channel: existing.channel,
      credential: existing.credential,
    };
    await setSession(session);
    return { ok: true, session };
  }

  const id = `u_${Date.now().toString(36)}`;
  const passwordHash = await hashPassword(password, id);
  const email = optionalEmail || `${username}@circle.local`;
  const user: CircleUser = {
    id,
    email,
    name,
    username,
    firstName,
    lastName,
    phone: phoneRaw,
    channel,
    credential,
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  await saveUsers(users);
  const session: CircleSession = {
    userId: id,
    email,
    name,
    username,
    phone: phoneRaw,
    channel,
    credential,
  };
  await setSession(session);
  return { ok: true, session };
}

export async function signIn(input: {
  /** Phone number (primary). Legacy field name `username` still accepted. */
  phone?: string;
  username?: string;
  password: string;
}): Promise<{ ok: true; session: CircleSession } | { ok: false; error: string }> {
  const raw = (input.phone || input.username || '').trim();
  const key = raw.toLowerCase().replace(/^@/, '');
  const keyDigits = normalizePhoneDigits(raw);

  if (apiEnabled) {
    // Prefer E.164 so server lookup matches the stored phone, including +91.
    const e164 = keyDigits.length >= 10 ? toE164(raw) || key : key;
    const res = await api.signin({
      username: keyDigits.length >= 10 ? e164 : key,
      password: input.password,
    });
    if (!res.ok) return { ok: false, error: res.error };
    const session = sessionFromApiUser(res.user, res.token);
    await setSession(session);
    return { ok: true, session };
  }

  const users = await loadUsers();
  const user = users.find(
    (u) =>
      (keyDigits.length >= 10 && normalizePhoneDigits(u.phone || '') === keyDigits) ||
      (u.username || '').toLowerCase() === key ||
      u.email.toLowerCase() === key
  );
  if (!user) return { ok: false, error: 'Incorrect phone number or password.' };
  const hash = await hashPassword(input.password, user.id);
  if (hash !== user.passwordHash) return { ok: false, error: 'Incorrect phone number or password.' };
  const session: CircleSession = {
    userId: user.id,
    email: user.email,
    name: user.name,
    username: user.username,
    phone: user.phone,
    channel: user.channel,
    credential: user.credential,
  };
  await setSession(session);
  return { ok: true, session };
}

/**
 * OTP one-time / recovery sign-in after phone OTP verified.
 * Prefer passing `{ token, user }` from api.verifyOtp when the server already
 * returned a session; otherwise request session via reset-otp `verified` bridge.
 */
export async function signInWithPhoneOtp(
  phoneRaw: string,
  opts?: { token?: string; user?: Record<string, string> }
): Promise<{ ok: true; session: CircleSession } | { ok: false; error: string }> {
  const keyDigits = normalizePhoneDigits(phoneRaw);
  if (keyDigits.length < 10) return { ok: false, error: 'Enter a valid phone number.' };

  if (opts?.token && opts?.user) {
    const session = sessionFromApiUser(opts.user, opts.token);
    await setSession(session);
    return { ok: true, session };
  }

  if (apiEnabled) {
    return { ok: false, error: 'Verify the phone code again to sign in.' };
  }

  const users = await loadUsers();
  const user = users.find((u) => normalizePhoneDigits(u.phone || '') === keyDigits);
  if (!user) return { ok: false, error: 'No account for that phone number.' };
  const session: CircleSession = {
    userId: user.id,
    email: user.email,
    name: user.name,
    username: user.username,
    phone: user.phone,
    channel: user.channel,
    credential: user.credential,
  };
  await setSession(session);
  return { ok: true, session };
}

/** Look up optional email on file for OTP dual-delivery messaging. */
export async function findEmailForPhone(phoneRaw: string): Promise<string | undefined> {
  const keyDigits = normalizePhoneDigits(phoneRaw);
  const users = await loadUsers();
  const user = users.find((u) => normalizePhoneDigits(u.phone || '') === keyDigits);
  const email = user?.email?.trim();
  if (email && !email.endsWith('@circle.local')) return email;
  return undefined;
}

export async function signOut() {
  const token = await getApiToken();
  try {
    if (apiEnabled && token) await api.signout(token);
  } finally {
    await setSession(null);
  }
}

export async function requestPasswordReset(
  emailRaw: string
): Promise<{ ok: true; message: string; demoToken?: string } | { ok: false; error: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!email.includes('@')) return { ok: false, error: 'Enter a valid email.' };

  if (apiEnabled) {
    const res = await api.forgot(email);
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, message: res.message, demoToken: res.demoToken };
  }

  const users = await loadUsers();
  const user = users.find((u) => u.email === email);
  const message =
    'If that email has a Circle account, a reset link is ready. It expires in one hour.';

  if (!user) return { ok: true, message };

  const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let resets: ResetRecord[] = [];
  try {
    const raw = await AsyncStorage.getItem(RESETS_KEY);
    resets = raw ? (JSON.parse(raw) as ResetRecord[]) : [];
  } catch {
    resets = [];
  }
  resets = resets.filter((r) => r.expiresAt > Date.now() && r.email !== email);
  resets.push({ email, token, expiresAt: Date.now() + 60 * 60 * 1000 });
  await AsyncStorage.setItem(RESETS_KEY, JSON.stringify(resets));

  return { ok: true, message, demoToken: token };
}

export async function resetPassword(input: {
  token: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const passwordError = passwordPolicyError(input.password);
  if (passwordError) return { ok: false, error: passwordError };

  if (apiEnabled) {
    const res = await api.reset(input.token, input.password);
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true };
  }

  let resets: ResetRecord[] = [];
  try {
    const raw = await AsyncStorage.getItem(RESETS_KEY);
    resets = raw ? (JSON.parse(raw) as ResetRecord[]) : [];
  } catch {
    resets = [];
  }
  const hit = resets.find((r) => r.token === input.token && r.expiresAt > Date.now());
  if (!hit) return { ok: false, error: 'Reset link is invalid or expired.' };

  const users = await loadUsers();
  const idx = users.findIndex((u) => u.email === hit.email);
  if (idx < 0) return { ok: false, error: 'Reset link is invalid or expired.' };

  users[idx] = {
    ...users[idx],
    passwordHash: await hashPassword(input.password, users[idx].id),
  };
  await saveUsers(users);
  await AsyncStorage.setItem(
    RESETS_KEY,
    JSON.stringify(resets.filter((r) => r.token !== input.token))
  );
  return { ok: true };
}
