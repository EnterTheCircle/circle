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

export const DEMO_OTP = '123456';

/**
 * TEMPORARY — remove once Twilio A2P 10DLC or toll-free verification is approved.
 * Accepts / issues code 123456 so signup + sign-in OTP can proceed while carriers block SMS.
 */
export const TEMP_OTP_BYPASS_CODE = '123456';
export const TEMP_OTP_BYPASS_ENABLED = true; // TEMPORARY: set false / delete after A2P or TF verified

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

/** E.164 — assumes US (+1) when 10 digits. */
export function toE164(raw) {
  const d = phoneDigits(raw);
  if (!d) return '';
  if (d.length === 10) return `+1${d}`;
  if (d.startsWith('1') && d.length === 11) return `+${d}`;
  if (String(raw).trim().startsWith('+')) return `+${d}`;
  return `+${d}`;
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
  if (code === 21608 || code === 21211) {
    return 'That phone number cannot receive SMS. Check the number and try again.';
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
  return String(crypto.randomInt(100000, 999999));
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
 * @returns {Promise<{ mode: string, code?: string, demoCode?: string, message: string, sid?: string }>}
 */
export async function sendOtp({ phoneE164, purpose = 'login' }) {
  if (!phoneE164 || phoneDigits(phoneE164).length < 10) {
    throw new Error('Enter a valid phone number.');
  }

  if (!twilioConfigured()) {
    return {
      mode: 'sandbox',
      demoCode: DEMO_OTP,
      code: DEMO_OTP,
      message: 'Sandbox OTP (Twilio not configured). Use 123456.',
    };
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

  try {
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
  } catch (err) {
    // TEMPORARY — A2P / toll-free pending: fall back so signup + sign-in can use 123456.
    if (TEMP_OTP_BYPASS_ENABLED) {
      console.warn(
        `[otp] TEMP bypass after SMS failure (${err.code || err.message}); use ${TEMP_OTP_BYPASS_CODE}`
      );
      return {
        mode: 'temp_bypass',
        code: TEMP_OTP_BYPASS_CODE,
        demoCode: TEMP_OTP_BYPASS_CODE,
        message:
          'SMS delivery is blocked pending Twilio carrier verification. Temporary code: 123456.',
      };
    }
    throw err;
  }
}

/** TEMPORARY — true when entered code is the bypass OTP (remove with TEMP_OTP_BYPASS_*). */
export function isTempOtpBypassCode(code) {
  return TEMP_OTP_BYPASS_ENABLED && phoneDigits(code) === TEMP_OTP_BYPASS_CODE;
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
    // TEMPORARY — expose bypass flag for ops; remove after A2P / TF approved
    tempOtpBypass: TEMP_OTP_BYPASS_ENABLED,
    mode: !hasTwilio
      ? 'sandbox'
      : hasVerify
        ? 'twilio_verify'
        : hasMessaging || hasFrom
          ? 'twilio_sms'
          : 'misconfigured',
  };
}
