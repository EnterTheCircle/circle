/**
 * SMS OTP via Twilio Programmable Messaging (trial-friendly).
 *
 * Default: generate a 6-digit code server-side, SMS it with Messages API,
 * store a hash in phone_otps, verify by matching the hash.
 *
 * Optional upgrade (paid): set TWILIO_VERIFY_SERVICE_SID to use Twilio Verify
 * instead (Twilio generates + checks codes).
 *
 * No credentials: sandbox mode — fixed DEMO_OTP "123456".
 *
 * Env (Render / server only — never EXPO_PUBLIC_*):
 *   TWILIO_ACCOUNT_SID
 *   TWILIO_AUTH_TOKEN
 *   TWILIO_PHONE_NUMBER or TWILIO_FROM_NUMBER  (E.164 From — required for Messages)
 *   TWILIO_VERIFY_SERVICE_SID    (optional; paid accounts only)
 */

import crypto from 'crypto';

export const DEMO_OTP = '123456';

function twilioConfigured() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
}

function verifyServiceSid() {
  return (process.env.TWILIO_VERIFY_SERVICE_SID || '').trim();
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
    const err = new Error(msg);
    err.twilio = data;
    throw err;
  }
  return data;
}

export function hashOtpCode(code, phoneE164) {
  return crypto.createHash('sha256').update(`${phoneE164}:${code}`).digest('hex');
}

export function generateOtpCode() {
  return String(crypto.randomInt(100000, 999999));
}

/**
 * Send OTP.
 * Returns { mode: 'twilio_sms'|'twilio_verify'|'sandbox', code?, demoCode?, message }.
 * For twilio_sms / sandbox, `code` (or demoCode) must be hashed into phone_otps by the caller.
 */
export async function sendSmsOtp({ phoneE164, purpose }) {
  if (!twilioConfigured()) {
    return {
      mode: 'sandbox',
      demoCode: DEMO_OTP,
      code: DEMO_OTP,
      message: 'Sandbox OTP (Twilio not configured). Use 123456.',
    };
  }

  // Paid upgrade path — Twilio Verify (not available on typical trials).
  const service = verifyServiceSid();
  if (service) {
    await twilioForm(
      `https://verify.twilio.com/v2/Services/${service}/Verifications`,
      { To: phoneE164, Channel: 'sms' }
    );
    return {
      mode: 'twilio_verify',
      message: 'Code sent by SMS.',
    };
  }

  if (!fromNumber()) {
    throw new Error(
      'Set TWILIO_FROM_NUMBER or TWILIO_PHONE_NUMBER to your Twilio From number (E.164).'
    );
  }

  const code = generateOtpCode();
  const body = `Your Circle code is ${code}. It expires in 10 minutes.`;

  const fields = { To: phoneE164, From: fromNumber(), Body: body };
  await twilioForm(
    `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
    fields
  );
  return {
    mode: 'twilio_sms',
    code,
    message: 'Code sent by SMS.',
  };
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
  return {
    twilio: hasTwilio,
    verify: hasVerify,
    messagingFrom: hasFrom,
    mode: !hasTwilio
      ? 'sandbox'
      : hasVerify
        ? 'twilio_verify'
        : hasFrom
          ? 'twilio_sms'
          : 'misconfigured',
  };
}
