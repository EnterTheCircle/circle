/**
 * Circle API client. Hits live Render. EAS Update `--environment production`
 * currently has no dashboard env vars — never ship an empty URL or OTP breaks.
 */
const DEFAULT_API = 'https://circle-api-uk0t.onrender.com';
const RAW = process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API;

function normalizeBase(url: string) {
  if (!url) return '';
  const withProto = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return withProto.replace(/\/$/, '');
}

export const API_BASE = normalizeBase(RAW);
export const apiEnabled = Boolean(API_BASE);

export type NoteThreadDto = {
  id: string;
  introId?: string;
  topic: string;
  status: string;
  expiresAt: number;
  /** Epoch ms of the last thread update, including close. */
  updatedAt?: number;
  peer: { id: string; name: string; firstName: string; photo: string };
  openTo?: string;
  myOpenTo?: string;
  canSend: boolean;
  waitingOnThem: boolean;
  /** True when Circle/intro link is gone — history may remain but sending is locked. */
  relationshipEnded?: boolean;
  consecutive: number;
  reciprocated: boolean;
  unread: boolean;
  preview?: string;
  messages: { id: string; fromMe: boolean; body: string; createdAt: number }[];
  /** Their own Pulse topics (public card). Only on single-thread loads. */
  peerTopics?: PublicTopicDto[];
};

export type PublicTopicDto = {
  id: string;
  label: string;
  definition: string;
  inScope: string[];
  outOfScope: string[];
};

export type CustomTopicDto = PublicTopicDto & {
  raw: string;
  rulesText: string;
  public: boolean;
  version: number;
  updatedAt: number;
};

export type RefinedTopicDto = {
  raw: string;
  label: string;
  definition: string;
  inScope: string[];
  outOfScope: string[];
  flags: string[];
  suggestion: string;
  builtinOverlap: string;
  why: string;
};

export type HeldNoteDto = {
  id: string;
  threadId?: string;
  sender: { id: string; name: string; firstName: string; photo: string };
  body: string;
  reason: string;
  topicId?: string;
  topicLabel: string;
  createdAt: number;
};

export type ApiResult<T> = { ok: true } & T | { ok: false; error: string; code?: string };

/** A stuck server must never hang a screen (or app start) forever. */
const REQUEST_TIMEOUT_MS = 25_000;

async function request<T>(
  path: string,
  opts: RequestInit & { token?: string } = {}
): Promise<ApiResult<T>> {
  if (!API_BASE) return { ok: false, error: 'API not configured' };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers as Record<string, string> | undefined),
    };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    const { token: _token, ...fetchOpts } = opts;
    const res = await fetch(`${API_BASE}${path}`, {
      signal: abort.signal,
      ...fetchOpts,
      headers,
    });
    const data = (await res.json().catch(() => ({}))) as T & {
      ok?: boolean;
      error?: string;
      code?: string;
    };
    if (!res.ok || data.ok === false) {
      const rawErr = String(data.error || '');
      const htmlMiss = /cannot (get|post|put|delete)/i.test(rawErr);
      return {
        ok: false,
        error: htmlMiss
          ? `Cannot ${res.status === 404 ? 'reach' : 'use'} this API route yet (${res.status}).`
          : rawErr || `Request failed (${res.status})`,
        code: data.code || (res.status === 404 ? 'not_found' : undefined),
      };
    }
    return { ok: true, ...(data as T) };
  } catch {
    return { ok: false, error: 'Could not reach Circle servers. Check your connection.' };
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  signup: (body: Record<string, string>) =>
    request<{ token: string; user: Record<string, string> }>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  signin: (body: { username: string; password: string }) =>
    request<{ token: string; user: Record<string, string> }>('/auth/signin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  signout: (token: string) =>
    request('/auth/signout', { method: 'POST', token }),
  me: (token: string) =>
    request<{ user: Record<string, string>; profile: Record<string, unknown> | null }>('/me', {
      token,
    }),
  updateProfile: (token: string, body: Record<string, unknown>) =>
    request<{ profile: Record<string, unknown> }>('/me/profile', {
      method: 'PUT',
      token,
      body: JSON.stringify(body),
    }),
  updatePrivacy: (token: string, body: Record<string, boolean>) =>
    request<{ privacy: Record<string, boolean> }>('/me/privacy', {
      method: 'PUT',
      token,
      body: JSON.stringify(body),
    }),
  updateNotificationSettings: (token: string, body: Record<string, boolean>) =>
    request<{ notificationPrefs: Record<string, boolean> }>('/me/notification-settings', {
      method: 'PUT',
      token,
      body: JSON.stringify(body),
    }),
  deleteAccount: (token: string) =>
    request('/me', {
      method: 'DELETE',
      token,
    }),
  registerPushToken: (token: string, body: { token: string; platform?: string }) =>
    request('/me/push-token', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  clearPushToken: (token: string, pushToken: string) =>
    request('/me/push-token', {
      method: 'DELETE',
      token,
      body: JSON.stringify({ token: pushToken }),
    }),
  forgot: (email: string) =>
    request<{ message: string; demoToken?: string }>('/auth/forgot', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  reset: (token: string, password: string) =>
    request('/auth/reset', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),
  track: (
    body: { type: string; path?: string; visitorId?: string; meta?: Record<string, unknown> },
    token?: string
  ) =>
    request('/analytics/track', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  network: (token: string) =>
    request<{
      first: import('@/constants/mockData').Person[];
      second: import('@/constants/mockData').Person[];
      known?: import('@/constants/mockData').Person[];
    }>('/me/network', { token }),
  removeFromCircle: (token: string, personId: string) =>
    request(`/me/circle/${encodeURIComponent(personId)}`, {
      method: 'DELETE',
      token,
    }),
  founderQaWire: (
    token: string,
    body: { bridge?: string; peer?: string; misha?: string; nimish?: string }
  ) =>
    request<{
      surya: { id: string; name: string };
      bridge: { id: string; name: string };
      peer: { id: string; name: string };
      known: string;
      circle: string;
    }>('/founder/qa-wire', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  notifications: (token: string) =>
    request<{
      notifications: {
        id: string;
        title: string;
        body: string;
        time_label?: string;
        person_id?: string;
        unread?: boolean;
        action?: string;
        ask_id?: string;
      }[];
    }>('/me/notifications', { token }),
  markNotificationsRead: (token: string) =>
    request<{ ok: boolean }>('/me/notifications/read', {
      method: 'POST',
      token,
      body: JSON.stringify({}),
    }),
  clearNotifications: (token: string) =>
    request<{ ok: boolean }>('/me/notifications', {
      method: 'DELETE',
      token,
    }),
  clearNotification: (token: string, id: string) =>
    request<{ ok: boolean }>(`/me/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    }),
  personCircle: (token: string, personId: string) =>
    request<{ people: import('@/constants/mockData').Person[] }>(`/people/${personId}/circle`, {
      token,
    }),
  createIntro: (
    token: string,
    body: Record<string, unknown>
  ) =>
    request<{ id: string }>('/intros', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  intros: (token: string) =>
    request<{ intros: import('@/constants/mockData').IntroRequest[] }>('/me/intros', { token }),
  respondIntro: (
    token: string,
    id: string,
    action: 'accept' | 'decline',
    opts?: { note?: string }
  ) =>
    request<{ status: string; channelRevealed?: boolean }>(`/intros/${id}/respond`, {
      method: 'POST',
      token,
      body: JSON.stringify({ action, note: opts?.note || '' }),
    }),
  notes: (token: string) =>
    request<{ threads: NoteThreadDto[] }>('/notes', { token }),
  openNote: (token: string, body: { peerId: string; introId?: string; linkCode?: string }) =>
    request<{ thread: NoteThreadDto }>('/notes', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  pulseLink: (token: string) =>
    request<{
      enabled: boolean;
      token: string | null;
      code?: string | null;
      used: number;
      limit: number;
      spent?: boolean;
    }>('/me/pulse-link', { token }),
  remintPulseLink: (token: string, limit?: number) =>
    request<{
      enabled: boolean;
      token: string | null;
      code?: string | null;
      used: number;
      limit: number;
      spent?: boolean;
    }>('/me/pulse-link/remint', {
      method: 'POST',
      token,
      body: JSON.stringify(limit ? { limit } : {}),
    }),
  openPulseLink: (token: string, code: string) =>
    request<{ peerId: string; peerName: string }>('/pulse-link/open', {
      method: 'POST',
      token,
      body: JSON.stringify({ code, linkCode: code }),
    }),
  note: (token: string, id: string) =>
    request<{ thread: NoteThreadDto }>(`/notes/${id}`, { token }),
  sendNote: (token: string, id: string, body: string) =>
    request<{ thread: NoteThreadDto }>(`/notes/${id}/messages`, {
      method: 'POST',
      token,
      body: JSON.stringify({ body }),
    }),
  reportNoteGate: (
    token: string,
    id: string,
    body: { body: string; code?: string; reason?: string }
  ) =>
    request<{ id: string }>(`/notes/${id}/gate-report`, {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  reportBug: (
    token: string,
    body: {
      title?: string;
      body: string;
      screen?: string;
      platform?: string;
      appVersion?: string;
      buildId?: string;
      deviceMeta?: Record<string, string | number | boolean | null>;
    }
  ) =>
    request<{ id: string }>('/bugs', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  closeNote: (token: string, id: string) =>
    request<{ thread: NoteThreadDto | null; destroyed?: boolean }>(`/notes/${id}/close`, {
      method: 'POST',
      token,
      body: JSON.stringify({}),
    }),
  updateNoteOpenTo: (token: string, id: string, openTo: string) =>
    request<{ thread: NoteThreadDto }>(`/notes/${id}/open-to`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ openTo }),
    }),
  customTopics: (token: string) =>
    request<{ enabled: boolean; topics: CustomTopicDto[]; max: number }>('/open-to/topics', { token }),
  refineCustomTopic: (token: string, raw: string) =>
    request<{ topic: RefinedTopicDto }>('/open-to/topics/refine', {
      method: 'POST',
      token,
      body: JSON.stringify({ raw }),
    }),
  createCustomTopic: (
    token: string,
    body: {
      raw: string;
      label: string;
      definition: string;
      inScope: string[];
      outOfScope: string[];
      rulesText?: string;
    }
  ) =>
    request<{ topic: CustomTopicDto }>('/open-to/topics', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  updateCustomTopic: (token: string, id: string, body: { rulesText?: string; public?: boolean }) =>
    request<{ topic: CustomTopicDto }>(`/open-to/topics/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    }),
  addCustomTopicRule: (token: string, id: string, sentence: string) =>
    request<{ topic: CustomTopicDto }>(`/open-to/topics/${id}/rules`, {
      method: 'POST',
      token,
      body: JSON.stringify({ sentence }),
    }),
  deleteCustomTopic: (token: string, id: string) =>
    request<Record<string, never>>(`/open-to/topics/${id}`, { method: 'DELETE', token }),
  heldNotes: (token: string) =>
    request<{ held: HeldNoteDto[]; count: number }>('/open-to/held', { token }),
  decideHeldNote: (token: string, id: string, decision: 'let_through' | 'not_now') =>
    request<{ delivered: boolean; detail: string; suggestion: string; topicId?: string }>(
      `/open-to/held/${id}/decide`,
      { method: 'POST', token, body: JSON.stringify({ decision }) }
    ),
  linkedInLookup: (
    body: {
      firstName: string;
      lastName: string;
      profession?: string;
      location?: string;
      company?: string;
    },
    token?: string
  ) =>
    request<{
      candidates: {
        id: string;
        name: string;
        firstName: string;
        lastName: string;
        profession: string;
        company: string;
        location: string;
        headline: string;
        photoUrl: string;
        interests: string[];
        languages: string[];
        linkedinUrl: string;
        confidence: number;
        rationale: string;
      }[];
      warning?: string;
      source: string;
    }>('/profile/linkedin-lookup', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  matchContacts: (body: { emails?: string[]; phones?: string[] }, token?: string) =>
    request<{
      matches: { userId: string; name: string; email?: string; phoneKey?: string; addedYou?: boolean }[];
    }>('/contacts/match', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  knownBy: (token?: string) =>
    request<{ people: { userId: string; name: string; phoneKey?: string }[] }>('/me/known-by', {
      token,
    }),
  softKnown: (
    body: { personId?: string; phone?: string; name?: string },
    token?: string
  ) =>
    request<{
      mode: 'link' | 'pending' | 'circle';
      personId?: string;
      phoneKey?: string;
      name?: string;
      alreadyConnected?: boolean;
      alreadyKnown?: boolean;
      mutualKnown?: boolean;
    }>('/known', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  removeKnown: (token: string, personId: string, phone?: string) =>
    request(
      `/known/${encodeURIComponent(personId)}${
        phone ? `?phone=${encodeURIComponent(phone)}` : ''
      }`,
      {
        method: 'DELETE',
        token,
      }
    ),
  referralGet: (token: string) =>
    request<{ code: string }>('/referral', { token }),
  referralApply: (body: { code: string }, token?: string) =>
    request<{
      inviter?: { id: string; name: string };
      alreadyConnected?: boolean;
      connected?: boolean;
    }>(
      '/referral/apply',
      {
        method: 'POST',
        token,
        body: JSON.stringify(body),
      }
    ),
  knownPending: (token: string) =>
    request<{ pending: { phone: string; phoneKey: string; name: string }[] }>('/known/pending', {
      token,
    }),
  phraseMine: (token: string) =>
    request<{
      phrase: string;
      secondsLeft: number;
      bucket: number;
      pending?: import('@/lib/phraseConnect').PhrasePending[];
    }>('/connect/phrase/mine', {
      method: 'POST',
      token,
      body: JSON.stringify({}),
    }),
  phraseActivate: (
    body: { theirPhrase: string; myName: string },
    token?: string
  ) =>
    request<{
      pending: Record<string, unknown> | null;
      connected?: boolean;
      mutualKnown?: boolean;
      alreadyConnected?: boolean;
      peer?: { id: string; name: string };
    }>('/connect/phrase/activate', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
  phraseConfirm: (body: { theirPhrase: string; myName: string }, token?: string) =>
    request<{ pending: Record<string, unknown>; peer?: { id: string; name: string } }>(
      '/connect/phrase/confirm',
      {
        method: 'POST',
        token,
        body: JSON.stringify(body),
      }
    ),
  inviteGet: (token: string) =>
    request<{ invite: { token: string; createdAt: number; used: boolean } }>('/connect/invite', {
      token,
    }),
  inviteMint: (token: string) =>
    request<{ invite: { token: string; createdAt: number; used: boolean } }>(
      '/connect/invite/mint',
      {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      }
    ),
  inviteConsume: (body: { token: string }, authToken?: string) =>
    request<{
      peer: { id: string; name: string };
      method: string;
      status?: 'connected' | 'pending_confirm';
      mutualKnown?: boolean;
      pendingId?: string;
      alreadyConnected?: boolean;
    }>('/connect/invite/consume', {
      method: 'POST',
      token: authToken,
      body: JSON.stringify(body),
    }),
  inviteConfirm: (body: { pendingId: string }, authToken?: string) =>
    request<{ peer: { id: string; name: string }; method: string; status?: string }>(
      '/connect/invite/confirm',
      {
        method: 'POST',
        token: authToken,
        body: JSON.stringify(body),
      }
    ),
  invitePending: (token: string) =>
    request<{
      pending: {
        id: string;
        redeemerId: string;
        redeemerName: string;
        createdAt: string;
        expiresAt: string;
      }[];
    }>('/connect/invite/pending', { token }),
  /** Send phone OTP (signup | login | recovery). */
  sendOtp: (body: { phone: string; purpose: string; email?: string }) =>
    request<{
      message: string;
      deliveredTo?: string[];
      provider?: string;
    }>('/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  /** Verify phone OTP; login/recovery may include session token. */
  verifyOtp: (body: { phone: string; code: string; password?: string }) =>
    request<{
      purpose?: string;
      verified?: boolean;
      token?: string;
      user?: Record<string, string>;
    }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  /** Forgot password → send OTP to phone (recovery path). */
  forgotOtp: (phone: string) =>
    request<{ message: string }>('/auth/forgot-otp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  /** Verify OTP and set new password (or return session). */
  resetWithOtp: (body: { phone: string; code: string; password: string }) =>
    request<{ token?: string; user?: Record<string, string>; message?: string }>(
      '/auth/reset-otp',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  createInvite: (
    body: { inviteeId: string; inviteeName: string; joinUrl?: string },
    token?: string
  ) =>
    request<{
      id: string;
      layer: 'known';
      createsCircleEdge: false;
      reward: 'reconnect_perk';
      perk: string;
      joinUrl?: string;
    }>('/invites', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),
};
