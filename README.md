# Circle

**The world is more connected than you know. Discover your Circle.**

Circle turns **passive familiarity into active connection**. Most people already know enough people — they just can’t see who those people are, who *they* know, or have a reason to reach out. Circle is for **reactivation**, not cold discovery and not a content feed.

Happenstance searches contacts you already have on file. LinkedIn gives you a professional contact. Circle gives someone a **reason to reach out** to the person they’ve been meaning to text — through warm, **consentful intros**, never public posts.

> Prototype / open-source client. Demo and local data power the orbit, discover, and intro flows so you can experience the product.

**Source:** [github.com/EnterTheCircle/circle](https://github.com/EnterTheCircle/circle)  
Invite links use the `mycircle://` app scheme only — there is no public website.

## Product principles

| Principle | What it means |
| --- | --- |
| **No feed** | No likes, followers, or public posts. Paths and people only. |
| **Known → Circle** | Soft Known (on your map) vs hard Circle (both confirmed). Adds are unlimited; one-tap follows are not. |
| **Mutual effort** | Circle edges need synchronized action: link, phone tap, phrase, or QR. |
| **Intros open a door** | Asking a mutual never auto-adds anyone. Consent first; message via their preferred channel. |
| **Ghost / confidential** | Friends-of-friends can see a category or “?” — identity stays hidden until you choose. |

## Surfaces

| Surface | What it does |
| --- | --- |
| **Orbit** | Your people on rings — Known dim/dashed, Circle solid |
| **Discover** | Search people already in reach (Circle first, then Known) |
| **Intros** | Ask a mutual to vouch; they accept or decline — never auto-add |
| **Connect** | Soft Known from contacts; hard Circle via mutual proofs |

Lead with **adding the people you actually know**. Professional help, referrals, and favors are what the circle unlocks later — not why you join.

## Stack

- [Expo](https://expo.dev) SDK 58 · React Native · Expo Router
- Web + iOS + Android from one codebase
- Auth API + Postgres on [Render](https://render.com) (`server/` + `render.yaml`)
- Without `EXPO_PUBLIC_API_URL`, the client falls back to local AsyncStorage

## Quick start

```bash
npm install
npx expo start
```

- Press `w` for web  
- Scan the QR with Expo Go for phone  

```bash
npx expo export -p web   # production web bundle → dist/
```

## EAS Update (OTA, free for JS/assets)

Ship JavaScript and asset changes without a native rebuild (no EAS Build credits). Native changes (new native modules, permissions, SDK bumps) still need `eas build`.

**One-time:** production builds must include `expo-updates`, `updates.url`, `runtimeVersion`, and a `channel` from `eas.json`. After that binary is on TestFlight/App Store:

```bash
# Publish JS/asset update to production TestFlight / store builds
npx eas-cli@latest update --channel production --message "Describe the change" --environment production

# Preview channel (internal builds)
npx eas-cli@latest update --channel preview --message "QA copy" --environment preview
```

- Channel must match the build profile (`production` → `channel: "production"` in `eas.json`).
- Runtime version uses `appVersion` policy (`1.0.0` in `app.json`) — keep that version stable for OTA compatibility.
- Users typically force-quit and reopen the app up to twice to download and apply the update.
- Docs: https://docs.expo.dev/eas-update/getting-started/

## TestFlight (EAS build + direct Apple upload)

Do **not** use `eas submit` / `--auto-submit` — Expo’s submit queue has stalled for this project. Build in the cloud, then upload the IPA with Apple’s `altool` (same path as build 20):

```bash
# 1) Cloud build only (autoIncrement → next iOS build number)
npx eas-cli@latest build -p ios --profile production --non-interactive --no-wait

# 2) When FINISHED, download the IPA from the build’s artifact URL, then:
mkdir -p ~/.appstoreconnect/private_keys
cp -f credentials/AuthKey_66BGXM4BJK.p8 ~/.appstoreconnect/private_keys/
xcrun altool --upload-app --type ios --file path/to/app.ipa \
  --apiKey 66BGXM4BJK \
  --apiIssuer d83e5ff7-7389-4e22-a17e-31e35daa8003
```

ASC API key paths also live under `eas.json` → `submit.production.ios` (for reference only — prefer altool).

## Deploy backend (Render)

Blueprint file: [`render.yaml`](./render.yaml) — creates **circle-db** (Postgres), **circle-api** (Node), and **circle-web** (static).

1. Push this repo to GitHub (already done if you use EnterTheCircle/circle).
2. Open [Render Dashboard](https://render.com) → **New** → **Blueprint**.
3. Connect the **EnterTheCircle/circle** repo (or your fork).
4. Confirm it finds `render.yaml` → **Apply** / **Deploy Blueprint**.
5. Wait until **circle-api** shows Live and `/health` returns `{"ok":true}`.
6. Open **circle-api** → copy the public URL (e.g. `https://circle-api-xxxx.onrender.com`).
7. For local testing: copy `.env.example` → `.env.local` and set `EXPO_PUBLIC_API_URL` to that URL.
8. Sign up in the app — accounts land in Postgres. Create the Founder account yourself; do not put secrets in git.

Free Postgres expires after 30 days — upgrade before then if you want to keep data.

## License

MIT — see [LICENSE](./LICENSE).
