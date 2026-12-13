#!/usr/bin/env node
/**
 * Wire simulator QA graph (founder auth):
 *   Misha Known → Surya
 *   Misha Circle ↔ Nimish
 *   Unlink Surya↔Misha Circle (and Surya↔Nimish) so phrase/Known tests work
 *
 *   SURYA_TOKEN=… node server/scripts/wire-misha-nimish.mjs
 *   # or: SURYA_PHONE=9297861716 OTP_CODE=###### node …
 */
const API = (process.env.API_BASE || 'https://circle-api-uk0t.onrender.com').replace(/\/$/, '');

async function req(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function founderToken() {
  if (process.env.SURYA_TOKEN) return process.env.SURYA_TOKEN;
  const phone = process.env.SURYA_PHONE || '9297861716';
  const sent = await req('/auth/otp/send', {
    method: 'POST',
    body: JSON.stringify({ phone, purpose: 'login' }),
  });
  if (!sent.data.ok) throw new Error(`otp send failed: ${JSON.stringify(sent.data)}`);
  const code = process.env.OTP_CODE || sent.data.demoCode;
  if (!code) {
    throw new Error(
      'Set OTP_CODE to the SMS Surya just received (or SURYA_TOKEN), then re-run.'
    );
  }
  const verified = await req('/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ phone, code }),
  });
  if (!verified.data.token) {
    throw new Error(`otp verify failed: ${JSON.stringify(verified.data)}`);
  }
  return verified.data.token;
}

async function main() {
  const token = await founderToken();
  const { status, data } = await req('/founder/qa-wire', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ bridge: 'Misha', peer: 'Nimish' }),
  });
  console.log(status, JSON.stringify(data, null, 2));
  if (!data.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
