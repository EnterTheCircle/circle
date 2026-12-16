/**
 * Phone OTP for Circle — signup verify, recovery / can’t-sign-in code, one-time sign-on.
 *
 * Hits Render `/auth/otp/send` + `/auth/otp/verify`.
 * SMS credentials live on the **server** (Render), never as EXPO_PUBLIC_* / EAS client secrets.
 */

import { api, apiEnabled } from '@/lib/api';
import { formatPhoneMask, normalizePhone, phoneDigits, toE164 } from '@/lib/phoneFormat';

export const OTP_LENGTH = 6;
export const OTP_RESEND_COOLDOWN_SEC = 45;

export type OtpPurpose = 'signup' | 'login' | 'recovery';

export type OtpChallenge = {
  phone: string;
  email?: string;
  purpose: OtpPurpose;
  expiresAt: string;
  attempts: number;
};

/**
 * Start OTP. Always sent to phone via Twilio; if email provided, also noted for dual delivery.
 */
export async function sendPhoneOtp(
  phone: string,
  opts?: { purpose?: OtpPurpose; email?: string }
): Promise<
  | {
      ok: true;
      challenge: OtpChallenge;
      deliveredTo: string[];
      message?: string;
      provider?: string;
    }
  | { ok: false; error: string }
> {
  const trimmed = toE164(phone) || phone.trim();
  const d = phoneDigits(trimmed);
  if (d.length < 10 || d.length > 15) {
    return { ok: false, error: 'Enter a valid phone number before verifying.' };
  }

  if (!apiEnabled) {
    return { ok: false, error: 'Circle servers are not configured. Cannot send a code.' };
  }

  const email = (opts?.email || '').trim().toLowerCase() || undefined;
  const purpose = opts?.purpose || 'signup';

  const res = await api.sendOtp({ phone: trimmed, purpose, email });
  if (!res.ok) {
    return { ok: false, error: publicOtpError(res.error) };
  }

  return {
    ok: true,
    challenge: {
      phone: trimmed,
      email,
      purpose,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      attempts: 0,
    },
    deliveredTo: res.deliveredTo || (email ? ['phone', 'email'] : ['phone']),
    message: res.message,
    provider: res.provider,
  };
}

export async function verifyPhoneOtp(
  phone: string,
  code: string
): Promise<
  | { ok: true; purpose: OtpPurpose; token?: string; user?: Record<string, string> }
  | { ok: false; error: string }
> {
  const entered = String(code || '').replace(/\D/g, '');
  if (entered.length !== OTP_LENGTH) {
    return { ok: false, error: `Enter the ${OTP_LENGTH}-digit code.` };
  }

  if (!apiEnabled) {
    return { ok: false, error: 'Circle servers are not configured. Cannot verify.' };
  }

  const res = await api.verifyOtp({ phone: toE164(phone) || phone, code: entered });
  if (!res.ok) {
    return { ok: false, error: res.error || 'Incorrect code. Try again.' };
  }

  return {
    ok: true,
    purpose: (res.purpose as OtpPurpose) || 'login',
    token: res.token,
    user: res.user,
  };
}

/** Keep carrier internals off the signup screen. */
function publicOtpError(error?: string) {
  const raw = String(error || '').trim();
  if (!raw) return 'Could not send code.';
  if (/invalid parameter/i.test(raw) || /cannot receive (a text|sms)/i.test(raw)) {
    return 'That phone number cannot receive a text. Use a mobile number that can get SMS.';
  }
  return raw;
}

export function clearPhoneOtp() {
  /* no local challenge — server holds hashed codes */
}

export function maskPhone(phone: string): string {
  const e164 = toE164(phone) || phone.trim();
  const d = phoneDigits(e164);
  if (d.length < 4) return phone.trim() || '•••';
  if (e164.startsWith('+1') && d.length === 11) {
    return formatPhoneMask(d.slice(1)).replace(/\d(?=\d{4})/g, '•');
  }
  const parsed = e164.startsWith('+91') ? '+91' : e164.slice(0, Math.max(2, e164.length - 10));
  return `${parsed} •••••• ${d.slice(-4)}`;
}

/** Normalize for compare — re-export. */
export { normalizePhone, formatPhoneMask, phoneDigits };
