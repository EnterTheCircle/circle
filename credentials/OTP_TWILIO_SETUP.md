# Circle OTP — Twilio → Render (production)

**Goal:** real SMS OTP in TestFlight / production. Secrets live on **Render `circle-api` only** — never in EAS or `EXPO_PUBLIC_*`.

| Mode | When | Code the user enters |
| --- | --- | --- |
| Sandbox | No Twilio env on the API | Always `123456` |
| Trial Messages | Twilio set + `TWILIO_TRIAL_TEMPLATES=1` | App stores its own code in DB; SMS body is Twilio’s `sms_2fa` template (not our digits). Recipients must be Console-verified. |
| Production Messages | **Paid** Twilio + custom body | SMS says `Your Circle code is ######` — that code verifies |
| Twilio Verify (optional) | Paid + `TWILIO_VERIFY_SERVICE_SID` | Twilio generates + checks the code |

## Verdict: trial cannot send custom OTP bodies

Twilio trial rejects custom `Body` text (**error 572006**). Trial `Body` must be a template id (`sms_2fa`, etc.). There is **no** way to keep the free trial and deliver Circle’s own “Your Circle code is …” SMS.

For production OTP that matches the app:

1. **Upgrade** the Twilio account (add payment method).
2. Keep / buy the From number (**~\$1/month** US local + **pennies per SMS**).
3. Unset `TWILIO_TRIAL_TEMPLATES` on Render (or set it to anything other than `1`).
4. Deploy API with Twilio env (see one-command below — **do not run until Surya confirms**).

Until then: TestFlight / clients without a live Twilio Render config use **sandbox `123456`**. Verified trial recipients can still get a template SMS, but that text is **not** the Circle code in the DB.

---

## 1) Surya — upgrade Twilio (required for real OTP text)

1. Open [Twilio Console](https://console.twilio.com/).
2. Click the **Trial** banner (top left) or search **Upgrade** → **Upgrade your account**.
3. Add billing / payment method and a small starting balance (a few dollars is enough).
4. Confirm the account is no longer “Trial”.
5. **Complete Trust Hub / primary compliance (KYC)** — required after paid upgrade. Until the primary customer profile is **Approved**, Messages API returns **401 / error 20003** (“Primary compliance profile is not approved”) and custom OTP SMS will not send. Console → **Trust Hub** → finish business / identity verification and wait for approval.
6. Keep the From number **+1 737-258-3478** (or buy another US local under **Phone Numbers → Buy a number** if needed). Expect ~\$1/month for the number + ~\$0.0079/SMS (US) after free units.
7. After upgrade **and** KYC approval you can:
   - Send **custom** message bodies to **any** US number (no Console verify list).
   - Optionally create a **Verify** service later and set `TWILIO_VERIFY_SERVICE_SID` (not required — Messages + DB hash already works).

Server code always sends a custom Circle body (`Your Circle code is ######…`). There is no `TWILIO_TRIAL_TEMPLATES` path anymore.

### Env to put on Render `circle-api` after upgrade

```bash
TWILIO_ACCOUNT_SID=ACxxxxxxxx
TWILIO_AUTH_TOKEN=xxxxxxxx
TWILIO_MESSAGING_SERVICE_SID=MGxxxxxxxx   # preferred — Circle OTP Messaging Service
TWILIO_FROM_NUMBER=+18668633807           # toll-free fallback (must be TF-verified)
# TWILIO_PHONE_NUMBER is an accepted alias for From
# Optional: TWILIO_VERIFY_SERVICE_SID=VAxxxxxxxx
# Do NOT set TWILIO_TRIAL_TEMPLATES=1 after upgrade
```

**Paid ≠ deliverable.** A `Full` (paid) account removes trial recipient allowlists, but U.S. carriers still require either:

1. **A2P 10DLC** — Brand + Campaign approved, local 10DLC number in the Messaging Service sender pool, or
2. **Toll-Free verification** — verified TF number (or Messaging Service using it).

Until one of those is approved, Twilio accepts the API create (`200`) then marks the SMS **undelivered** (`30034` unregistered 10DLC / `30032` unverified toll-free). The server now polls delivery and returns that error to the client instead of a false “code sent.”

Local reference (gitignored): `server/.env.local` — copy values into Render; never commit them.

---

## 2) Misha — verify phone while still on trial

Until Surya upgrades, **only Console-verified numbers** can receive trial SMS (max ~5). Same path Surya used:

1. Misha: have her phone ready (SMS).
2. Surya (or whoever owns the Twilio login): Console → **Messaging** → **Try out SMS**  
   (or home → **Try it out** → **Communications** → **Send an SMS**).
3. Add Misha’s number as recipient (E.164, e.g. `+1…`).
4. Choose **verify by text / SMS** — **not** a phone call (API caller-ID verify is blocked on trial).
5. Misha enters the code Twilio texts her on that Console page.
6. After she is listed as verified, trial SMS to her number can succeed (still template bodies only until upgrade).

After upgrade: skip this — any number can receive Circle OTP SMS.

Surya’s founder number **+1 929-786-1716** should already be verified the same way.

---

## 3) Render deploy — prepare only (confirm before running)

Server code path (must be on the branch Render builds):

- `server/src/sms.js` — Messages / Verify / sandbox
- `server/src/index.js` — `/auth/otp/send`, `/auth/otp/verify`, `/auth/otp/status`
- Client: `lib/phoneOtp.ts` (soft-fails to sandbox `123456` if API missing OTP)

Blueprint: `render.yaml` declares Twilio keys as `sync: false` (set in dashboard or via script).

### One command (does **not** run unless you confirm)

```bash
CIRCLE_CONFIRM_RENDER_DEPLOY=1 ./credentials/render-deploy-otp.sh
```

What it does:

1. Loads `TWILIO_*` from the environment or `server/.env.local`.
2. Requires `RENDER_API_KEY` (Render Dashboard → Account Settings → API Keys).
3. Finds service **circle-api**, sets env vars, triggers a deploy.
4. Prints `curl …/auth/otp/status` — expect `"mode":"twilio_sms"` after live.

Without `CIRCLE_CONFIRM_RENDER_DEPLOY=1` the script only **dry-runs** (prints plan, exits 0).

### Manual dashboard alternative

1. Render → **circle-api** → **Environment** → add the three `TWILIO_*` vars above.
2. Remove `TWILIO_TRIAL_TEMPLATES` after upgrade.
3. **Manual Deploy** → Deploy latest commit (must include `server/src/sms.js` OTP routes).
4. Check: `curl -s https://circle-api-uk0t.onrender.com/auth/otp/status`

---

## 4) Smoke test after deploy

```bash
curl -s https://circle-api-uk0t.onrender.com/auth/otp/status
# production: "mode":"twilio_sms", "messagingFrom":true

curl -s -X POST https://circle-api-uk0t.onrender.com/auth/otp/send \
  -H 'content-type: application/json' \
  -d '{"phone":"9297861716","purpose":"signin"}'
# then enter the SMS code in the app (not 123456 once Twilio is live)
```

Sandbox (no keys): mode `sandbox`, code always `123456`.

## Client API

- `POST /auth/otp/send` — `{ phone, purpose, email? }`
- `POST /auth/otp/verify` — `{ phone, code }`
- Aliases: `/auth/forgot-otp`, `/auth/reset-otp`
