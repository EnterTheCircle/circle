# Circle API (Render)

Node + Postgres auth API for Circle. Deployed via the root `render.yaml` Blueprint.

## Local

```bash
cd server
npm install
DATABASE_URL=postgres://… npm start
```

Requires a Postgres URL (local Docker or Render External Database URL).

## Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Liveness |
| POST | `/auth/signup` | Create user + profile |
| POST | `/auth/signin` | Session token |
| POST | `/auth/signout` | Revoke token |
| GET | `/me` | Current user + profile |
| PUT | `/me/profile` | Update profile |
| POST | `/auth/forgot` | Reset token (email later) |
| POST | `/auth/reset` | Set new password |
| GET | `/auth/otp/status` | Twilio / sandbox mode |
| POST | `/auth/otp/send` | Send phone OTP |
| POST | `/auth/otp/verify` | Verify phone OTP |

## SMS OTP (Twilio)

Env on Render only: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (or `TWILIO_PHONE_NUMBER`).

See [`../credentials/OTP_TWILIO_SETUP.md`](../credentials/OTP_TWILIO_SETUP.md). Deploy helper (dry-run by default):

```bash
./credentials/render-deploy-otp.sh
# when confirmed:
CIRCLE_CONFIRM_RENDER_DEPLOY=1 ./credentials/render-deploy-otp.sh
```
