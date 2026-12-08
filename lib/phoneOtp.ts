/**
 * Phone OTP for Circle — signup verify, recovery / can’t-sign-in code, one-time sign-on.
 *
 * Requires EXPO_PUBLIC_API_URL → Render `/auth/otp/send` + `/auth/otp/verify`.
 * SMS credentials live on the **server** (Render), never as EXPO_PUBLIC_* / EAS client secrets.
 */

import { api, apiEnabled } from '@/lib/api';
import { formatPhoneMask, normalizePhone, phoneDigits } from '@/lib/phoneFormat';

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
 * Start OTP. Always “sent” to phone; if email provided, also noted for dual delivery.
 * When SMS is blocked (temp bypass), `demoCode` / `message` tell the client what to show.
 */
export async function sendPhoneOtp(
  phone: string,
  opts?: { purpose?: OtpPurpose; email?: string }
): Promise<
  | {
      ok: true;
      challenge: OtpChallenge;
      deliveredTo: string[];
      demoCode?: string;
      message?: string;
      provider?: string;
    }
  | { ok: false; error: string }
> {
  const trimmed = phone.trim();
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
    return { ok: false, error: res.error || 'Could not send code.' };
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
    demoCode: res.demoCode,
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
  const entered = phoneDigits(code);
  if (entered.length !== OTP_LENGTH) {
    return { ok: false, error: `Enter the ${OTP_LENGTH}-digit code.` };
  }

  if (!apiEnabled) {
    return { ok: false, error: 'Circle servers are not configured. Cannot verify.' };
  }

  const res = await api.verifyOtp({ phone, code: entered });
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

export function clearPhoneOtp() {
  /* no local challenge — server holds hashed codes */
}

export function maskPhone(phone: string): string {
  const d = phoneDigits(phone);
  if (d.length < 4) return phone.trim() || '•••';
  if (d.length === 10) return formatPhoneMask(d).replace(/\d(?=\d{4})/g, '•');
  return `••• ••• ${d.slice(-4)}`;
}

/** Normalize for compare — re-export. */
export { normalizePhone, formatPhoneMask, phoneDigits };
