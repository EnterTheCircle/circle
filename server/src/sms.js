/**
 * Reusable SMS OTP for Circle auth flows (signup verify, password reset, login).
 *
 * Prefer (in order):
 *   1) TWILIO_VERIFY_SERVICE_SID  — Twilio Verify (Twilio holds the code)
 *   2) TWILIO_MESSAGING_SERVICE_SID — Messages via Messaging Service / A2P pool
 *   3) TWILIO_FROM_NUMBER / TWILIO_PHONE_NUMBER — direct From (needs A2P or verified TF)
 *
 * Env (Render / server only — never EXPO_PUBLIC_*):
 *   TWILIO_ACCOUNT_SID
 *   TWILIO_AUTH_TOKEN
 *   TWILIO_MESSAGING_SERVICE_SID   (MG…)
 *   TWILIO_VERIFY_SERVICE_SID      (VA…, optional)
 *   TWILIO_FROM_NUMBER or TWILIO_PHONE_NUMBER
 */

import crypto from 'crypto';

const DELIVERY_WAIT_MS = 4500;
const DELIVERY_POLL_MS = 900;

function twilioConfigured() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
}

function verifyServiceSid() {
  return (process.env.TWILIO_VERIFY_SERVICE_SID || '').trim();
}

function messagingServiceSid() {
  return (process.env.TWILIO_MESSAGING_SERVICE_SID || '').trim();
}

function fromNumber() {
  return (
    process.env.TWILIO_PHONE_NUMBER ||
    process.env.TWILIO_FROM_NUMBER ||
    ''
  ).trim();
}

/** Digits only. */
export function phoneDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

/**
 * E.164. A leading + keeps the country the person chose, including India +91.
 * Bare 10-digit numbers stay US so existing accounts still match.
 */
export function toE164(raw) {
  const trimmed = String(raw || '').trim();
  const d = phoneDigits(trimmed);
  if (!d) return '';
  if (trimmed.startsWith('+')) return d.length >= 8 && d.length <= 15 ? `+${d}` : '';
  if (d.startsWith('00') && d.length > 10) {
    const rest = d.slice(2);
    return rest.length >= 8 && rest.length <= 15 ? `+${rest}` : '';
  }
  if (d.length === 10) return `+1${d}`;
  if (d.startsWith('1') && d.length === 11) return `+${d}`;
  if (d.length === 11 && d.startsWith('0') && /^[6-9]/.test(d.slice(1))) return `+91${d.slice(1)}`;
  if (d.length === 12 && d.startsWith('91') && /^[6-9]/.test(d.slice(2))) return `+${d}`;
  if (d.length >= 8 && d.length <= 15) return `+${d}`;
  return '';
}

function basicAuthHeader() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  return `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
}

async function twilioForm(url, fields) {
  const body = new URLSearchParams(fields);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.message || data.error_message || `Twilio error (${res.status})`;
    const err = new Error(friendlyTwilioError(data, msg));
    err.twilio = data;
    err.code = data.code || res.status;
    throw err;
  }
  return data;
}

async function twilioGet(url) {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: basicAuthHeader() },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.message || data.error_message || `Twilio error (${res.status})`;
    const err = new Error(friendlyTwilioError(data, msg));
    err.twilio = data;
    throw err;
  }
  return data;
}

function friendlyTwilioError(data, fallback) {
  const code = Number(data?.code || data?.error_code || 0);
  if (code === 30034) {
    return 'SMS blocked: US long-code is not on an approved A2P 10DLC campaign yet.';
  }
  if (code === 30032) {
    return 'SMS blocked: toll-free number is not verified for messaging yet.';
  }
  if (
    code === 21608 ||
    code === 21211 ||
    code === 60200 ||
    /invalid parameter\s*[`'"]?to/i.test(String(fallback || data?.message || ''))
  ) {
    return 'That phone number cannot receive a text. Use a mobile number that can get SMS.';
  }
  if (code === 60605) {
    return 'Texts to that country are turned off right now.';
  }
  if (code === 20003) {
    return 'Twilio rejected the request (auth or compliance). Check account credentials.';
  }
  return fallback || 'Could not send SMS.';
}

export function hashOtpCode(code, phoneE164) {
  return crypto.createHash('sha256').update(`${phoneE164}:${code}`).digest('hex');
}

export function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Poll Message SID until delivered/undelivered/failed or timeout.
 * Prevents false "code sent" when carriers block (30034 / 30032).
 */
async function awaitMessageDelivery(messageSid) {
  if (!messageSid) return { ok: true, status: 'unknown' };
  const account = process.env.TWILIO_ACCOUNT_SID;
  const url = `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages/${messageSid}.json`;
  const deadline = Date.now() + DELIVERY_WAIT_MS;
  let last = null;
  while (Date.now() < deadline) {
    last = await twilioGet(url);
    const status = String(last.status || '');
    if (['delivered', 'sent', 'receiving', 'received'].includes(status)) {
      return { ok: true, status, sid: messageSid };
    }
    if (['undelivered', 'failed', 'canceled'].includes(status)) {
      const err = new Error(
        friendlyTwilioError(
          { code: last.error_code, message: last.error_message },
          `SMS ${status}${last.error_code ? ` (${last.error_code})` : ''}.`
        )
      );
      err.twilio = last;
      err.code = last.error_code || status;
      throw err;
    }
    await sleep(DELIVERY_POLL_MS);
  }
  // Still queued/accepted — treat as optimistic success (carrier lag).
  return { ok: true, status: last?.status || 'accepted', sid: messageSid };
}

/**
 * Core reusable sender — used by signup, password-reset, login, recovery.
 * @param {{ phoneE164: string, purpose?: string }} opts
 * @returns {Promise<{ mode: string, code?: string, message: string, sid?: string }>}
 */
export async function sendOtp({ phoneE164, purpose = 'login' }) {
  if (!phoneE164 || phoneDigits(phoneE164).length < 10) {
    throw new Error('Enter a valid phone number.');
  }

  if (!twilioConfigured()) {
    throw new Error('Twilio is not configured. Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.');
  }

  const verifySid = verifyServiceSid();
  if (verifySid) {
    await twilioForm(`https://verify.twilio.com/v2/Services/${verifySid}/Verifications`, {
      To: phoneE164,
      Channel: 'sms',
    });
    return {
      mode: 'twilio_verify',
      message: 'Code sent by SMS.',
    };
  }

  const code = generateOtpCode();
  const body = `Your Circle code is ${code}. It expires in 10 minutes.`;
  const fields = { To: phoneE164, Body: body };

  const msgSid = messagingServiceSid();
  if (msgSid) {
    fields.MessagingServiceSid = msgSid;
  } else {
    const from = fromNumber();
    if (!from) {
      throw new Error(
        'Set TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_NUMBER for SMS delivery.'
      );
    }
    fields.From = from;
  }

  const created = await twilioForm(
    `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
    fields
  );
  await awaitMessageDelivery(created.sid);
  return {
    mode: 'twilio_sms',
    code,
    message: 'Code sent by SMS.',
    sid: created.sid,
  };
}

/** @deprecated Use sendOtp — kept as alias for existing imports. */
export async function sendSmsOtp(opts) {
  return sendOtp(opts);
}

/**
 * Check Twilio Verify code when mode is twilio_verify. Returns true/false, or null if unused.
 */
export async function checkTwilioVerify({ phoneE164, code }) {
  const service = verifyServiceSid();
  if (!service) return null;
  const data = await twilioForm(
    `https://verify.twilio.com/v2/Services/${service}/VerificationCheck`,
    { To: phoneE164, Code: code }
  );
  return data.status === 'approved';
}

export function smsProviderStatus() {
  const hasTwilio = twilioConfigured();
  const hasFrom = Boolean(fromNumber());
  const hasVerify = Boolean(verifyServiceSid());
  const hasMessaging = Boolean(messagingServiceSid());
  return {
    twilio: hasTwilio,
    verify: hasVerify,
    messagingService: hasMessaging,
    messagingFrom: hasFrom || hasMessaging,
    mode: !hasTwilio
      ? 'unconfigured'
      : hasVerify
        ? 'twilio_verify'
        : hasMessaging || hasFrom
          ? 'twilio_sms'
          : 'misconfigured',
  };
}
