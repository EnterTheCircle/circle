#!/usr/bin/env node
/**
 * Create two simulator test accounts on circle-api.
 *
 * Requires the API build that supports OTP test phones (mode: test → code 123456).
 *
 *   API_BASE=https://circle-api-uk0t.onrender.com node server/scripts/seed-test-pair.mjs
 *
 * Accounts (password for both: circle-test-1):
 *   Ava Tester  +1 (212) 555-1001  — Circle-linked to Surya on signup
 *   Ben Tester  +1 (212) 555-1002  — no extra server edge; soft-Known Ben on Ava in-app
 */
const API = (process.env.API_BASE || 'https://circle-api-uk0t.onrender.com').replace(/\/$/, '');
const PASSWORD = process.env.TEST_PASSWORD || 'circle-test-1';
const OTP = '123456';

const ACCOUNTS = [
  {
    key: 'ava',
    firstName: 'Ava',
    lastName: 'Tester',
    phone: '+12125551001',
    location: 'New York',
    username: 'avatester1001',
  },
  {
    key: 'ben',
    firstName: 'Ben',
    lastName: 'Tester',
    phone: '+12125551002',
    location: 'New York',
    username: 'bentester1002',
  },
];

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

async function ensureAccount(acct) {
  // Already exists? Prefer password sign-in.
  {
    const { status, data } = await req('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ phone: acct.phone, password: PASSWORD }),
    });
    if (status === 200 && data.token) {
      return { ...acct, token: data.token, user: data.user, created: false };
    }
  }

  const sent = await req('/auth/otp/send', {
    method: 'POST',
    body: JSON.stringify({ phone: acct.phone, purpose: 'signup' }),
  });
  if (!sent.data.ok) {
    throw new Error(`${acct.key} otp send failed: ${sent.status} ${JSON.stringify(sent.data)}`);
  }
  if (sent.data.provider !== 'test' && !sent.data.demoCode) {
    throw new Error(
      `${acct.key}: API is not on test-phone OTP yet (provider=${sent.data.provider}). Redeploy circle-api with the test-phone bypass, then re-run.`
    );
  }

  const verified = await req('/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ phone: acct.phone, code: OTP }),
  });
  if (!verified.data.ok && !verified.data.verified) {
    throw new Error(`${acct.key} otp verify failed: ${JSON.stringify(verified.data)}`);
  }

  const signup = await req('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      firstName: acct.firstName,
      lastName: acct.lastName,
      phone: acct.phone,
      password: PASSWORD,
      location: acct.location,
      username: acct.username,
      channel: 'email',
      credential: `${acct.username}@circle.local`,
    }),
  });
  if (!signup.data.ok || !signup.data.token) {
    throw new Error(`${acct.key} signup failed: ${JSON.stringify(signup.data)}`);
  }
  return { ...acct, token: signup.data.token, user: signup.data.user, created: !signup.data.existingAccount };
}

async function main() {
  console.log(`API_BASE=${API}`);
  const status = await req('/auth/otp/status');
  console.log('otp status', status.data);

  const ava = await ensureAccount(ACCOUNTS[0]);
  const ben = await ensureAccount(ACCOUNTS[1]);

  // Soft Known is client-only. Record an invite from Ava → Ben for server audit trail.
  if (ava.token && ben.user?.id) {
    const inv = await req('/invites', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ava.token}` },
      body: JSON.stringify({
        inviteeId: ben.user.id,
        inviteeName: `${ben.firstName} ${ben.lastName}`,
      }),
    });
    console.log('ava→ben invite', inv.status, inv.data.layer || inv.data.error || '');
  }

  console.log('\n=== Simulator logins ===');
  console.log(`Password (both): ${PASSWORD}`);
  console.log(`OTP if prompted: ${OTP}`);
  console.log('');
  console.log(`Sim A — Ava Tester`);
  console.log(`  phone  ${ava.phone}`);
  console.log(`  userId ${ava.user?.id || '?'}`);
  console.log(`  created ${ava.created}`);
  console.log('');
  console.log(`Sim B — Ben Tester`);
  console.log(`  phone  ${ben.phone}`);
  console.log(`  userId ${ben.user?.id || '?'}`);
  console.log(`  created ${ben.created}`);
  console.log('');
  console.log('Notes:');
  console.log('• Ava is Circle-linked to you (Surya) on signup — shows in your orbit.');
  console.log('• Soft-Known Ben on Ava: open Ava sim → Add → phrase/QR with Ben (or soft-add if you have their id).');
  console.log('• Phrase test: both sims → Connect → Running phrase → type each other’s words.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
