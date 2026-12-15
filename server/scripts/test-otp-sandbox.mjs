/**
 * Local unit checks for SMS helpers (no Twilio / no DB).
 * Messages-first OTP: sandbox hashes match verify path.
 * Run: node server/scripts/test-otp-sandbox.mjs
 */
import assert from 'assert';
import {
  DEMO_OTP,
  generateOtpCode,
  hashOtpCode,
  phoneDigits,
  sendSmsOtp,
  smsProviderStatus,
  toE164,
} from '../src/sms.js';

assert.equal(phoneDigits('(929) 786-1716'), '9297861716');
assert.equal(toE164('(929) 786-1716'), '+19297861716');
assert.equal(toE164('+1 929 786 1716'), '+19297861716');

const phone = '+19297861716';
const a = hashOtpCode(DEMO_OTP, phone);
const b = hashOtpCode(DEMO_OTP, phone);
const c = hashOtpCode('000000', phone);
assert.equal(a, b);
assert.notEqual(a, c);

const gen = generateOtpCode();
assert.match(gen, /^\d{6}$/);
assert.equal(hashOtpCode(gen, phone), hashOtpCode(gen, phone));

const status = smsProviderStatus();
assert.equal(status.mode, 'sandbox');
assert.equal(status.twilio, false);
assert.equal(status.verify, false);

const sent = await sendSmsOtp({ phoneE164: phone, purpose: 'login' });
assert.equal(sent.mode, 'sandbox');
assert.equal(sent.demoCode, DEMO_OTP);
assert.equal(sent.code, DEMO_OTP);
assert.equal(hashOtpCode(sent.code, phone), a);

console.log('otp-sandbox: ok', {
  status,
  mode: sent.mode,
  demoCode: sent.demoCode,
  hashRoundTrip: true,
});
