#!/usr/bin/env node
/**
 * Lightweight auth verification — endpoint calls only, no UI, no new accounts.
 * Usage:
 *   API_BASE=https://circle-api-uk0t.onrender.com node server/scripts/auth-verify.mjs
 *   # or against local: API_BASE=http://127.0.0.1:10000 node ...
 *
 * Uses existing Surya Khanna phone (9297861716). Does not create users.
 */
import { createHash } from 'node:crypto';

const API = (process.env.API_BASE || 'https://circle-api-uk0t.onrender.com').replace(/\/$/, '');
const SURYA_PHONE = process.env.SURYA_PHONE || '9297861716';
const TEMP_CODE = '123456';
const TEST_PASSWORD = process.env.AUTH_TEST_PASSWORD || `circle-verify-${Date.now().toString(36)}`;

const results = [];

function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  const mark = pass ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function req(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  return { status: res.status, data };
}

async function main() {
  console.log(`API_BASE=${API}`);
  console.log(`SURYA_PHONE=${SURYA_PHONE}`);
  console.log('---');

  // 0) Health
  {
    const { status, data } = await req('/health');
    record('health', status === 200 && data.ok === true, `status=${status}`);
  }

  // 1) Signup requires first + last name (no new account created)
  {
    const { status, data } = await req('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        password: 'notused1',
        phone: '+15555550100',
        location: 'New York',
        username: 'verifytmp',
        channel: 'email',
        credential: 'verify@circle.local',
      }),
    });
    const msg = String(data.error || '');
    const pass =
      status === 400 && /first|last|name/i.test(msg);
    record('signup_requires_first_last_name', pass, `${status} ${msg}`);
  }

  // 2) LinkedIn absent from auth OTP/status surfaces (no LinkedIn fields)
  {
    const { data } = await req('/auth/otp/status');
    const blob = JSON.stringify(data).toLowerCase();
    record(
      'linkedin_absent_from_otp_status',
      !blob.includes('linkedin'),
      Object.keys(data || {}).join(',')
    );
  }

  // 3) OTP send for existing Surya account
  let otpProvider = '';
  {
    const { status, data } = await req('/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify({ phone: SURYA_PHONE, purpose: 'login' }),
    });
    otpProvider = data.provider || '';
    const pass = status === 200 && data.ok === true;
    record(
      'otp_send_existing_surya',
      pass,
      `${status} provider=${otpProvider} demoCode=${data.demoCode || '-'} msg=${(data.message || '').slice(0, 80)}`
    );
    if (!pass) {
      console.log('Aborting remaining checks — cannot OTP as Surya.');
      printSummary();
      process.exit(1);
    }
  }

  // 4) OTP verify → session (temp bypass 123456 when provider allows)
  let token = '';
  {
    const code =
      otpProvider === 'temp_bypass' || otpProvider === 'sandbox' || otpProvider === ''
        ? TEMP_CODE
        : process.env.OTP_CODE || TEMP_CODE;
    const { status, data } = await req('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({
        phone: SURYA_PHONE,
        code,
        password: TEST_PASSWORD, // set known password for phone+password check
      }),
    });
    token = data.token || '';
    const pass = status === 200 && data.ok === true && !!token;
    record(
      'otp_verify_existing_surya',
      pass,
      `${status} user=${data.user?.username || data.user?.name || '-'} `
    );
    if (!pass) {
      printSummary();
      process.exit(1);
    }
  }

  // 5) Phone + password login for existing account (Surya after password set)
  {
    const { status, data } = await req('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ username: SURYA_PHONE, password: TEST_PASSWORD }),
    });
    const pass = status === 200 && data.ok === true && !!data.token;
    record(
      'phone_password_login_existing',
      pass,
      `${status} ${data.error || data.user?.name || data.user?.username || ''}`
    );
    if (pass) token = data.token;
  }

  // 5b) Also try E.164 form
  {
    const { status, data } = await req('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ username: `+1${SURYA_PHONE.replace(/\D/g, '').slice(-10)}`, password: TEST_PASSWORD }),
    });
    record(
      'phone_password_login_e164',
      status === 200 && data.ok === true,
      `${status} ${data.error || 'ok'}`
    );
  }

  // 6) Profile photo upload persists across re-login
  const marker = `data:image/png;base64,${Buffer.from(`circle-photo-${Date.now()}`).toString('base64')}`;
  {
    const me1 = await req('/me', { headers: { Authorization: `Bearer ${token}` } });
    const put = await req('/me/profile', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: me1.data.profile?.name || me1.data.user?.name || 'Surya Khanna',
        location: me1.data.profile?.location || 'New York',
        profession: me1.data.profile?.profession || '',
        company: me1.data.profile?.company || '',
        linkedin_handle: me1.data.profile?.linkedin_handle || '',
        pronouns: me1.data.profile?.pronouns || '',
        bio: me1.data.profile?.bio || '',
        photo: marker,
        interests: me1.data.profile?.interests || [],
      }),
    });
    record('profile_photo_put', put.status === 200 && put.data.ok === true, `status=${put.status}`);

    // Fresh login
    const again = await req('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ username: SURYA_PHONE, password: TEST_PASSWORD }),
    });
    const token2 = again.data.token;
    if (!token2) {
      record('profile_photo_persists_after_login', false, 're-login failed');
    } else {
      const me2 = await req('/me', { headers: { Authorization: `Bearer ${token2}` } });
      const photo = me2.data.profile?.photo || '';
      record(
        'profile_photo_persists_after_login',
        photo === marker,
        photo === marker ? 'match' : `got=${String(photo).slice(0, 48)}`
      );
    }
  }

  // 7) Signup with first+last on existing Surya phone → existingAccount or conflict (no new user)
  {
    const { status, data } = await req('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        firstName: 'Surya',
        lastName: 'Khanna',
        password: TEST_PASSWORD,
        phone: SURYA_PHONE,
        location: 'New York',
        channel: 'email',
        credential: 'surya@circle.local',
      }),
    });
    const pass =
      (status === 200 && (data.existingAccount === true || data.ok === true)) ||
      (status === 409 && data.code === 'ACCOUNT_EXISTS');
    record(
      'signup_existing_surya_no_duplicate',
      pass,
      `${status} existing=${data.existingAccount} err=${data.error || ''}`
    );
  }

  printSummary();
  const failed = results.filter((r) => !r.pass).length;
  process.exit(failed ? 1 : 0);
}

function printSummary() {
  console.log('---');
  const failed = results.filter((r) => !r.pass);
  console.log(`Result: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('Failed:');
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
