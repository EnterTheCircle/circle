/**
 * Local unit checks for SMS helpers. Does not send SMS.
 * Run: node server/scripts/test-otp-sandbox.mjs
 */
import assert from 'assert';
import {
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
assert.equal(toE164('+91 98765 43210'), '+919876543210');
assert.equal(toE164('09876543210'), '+919876543210');
assert.equal(toE164('919876543210'), '+919876543210');

const phone = '+19297861716';
const code = generateOtpCode();
assert.match(code, /^\d{6}$/);
assert.equal(hashOtpCode(code, phone), hashOtpCode(code, phone));
assert.notEqual(hashOtpCode(code, phone), hashOtpCode('000000', phone));

const status = smsProviderStatus();
assert.equal(typeof status.twilio, 'boolean');
assert.equal(typeof status.verify, 'boolean');
assert.ok(['unconfigured', 'twilio_verify', 'twilio_sms', 'misconfigured'].includes(status.mode));
assert.equal('testPhones' in status, false);

if (!status.twilio) {
  await assert.rejects(
    () => sendSmsOtp({ phoneE164: phone, purpose: 'login' }),
    /Twilio is not configured/
  );
}

console.log('otp-sandbox: ok', { status, hashRoundTrip: true });
