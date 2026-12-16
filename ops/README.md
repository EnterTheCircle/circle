# Circle Ops (local only)

Private founder dashboard for KPIs and message-gate reviews. **Not shipped in the app.**

## Open it (on this Mac)

In Terminal from the repo:

```bash
npm run ops
```

Then in **Safari or Chrome** open:

**http://127.0.0.1:4747**

Sign in with your founder Circle username/phone + password  
(or paste a founder session token).

Or double-click `ops/open.command` in Finder.

## Who can access

- Binds to **127.0.0.1** only — phones / other PCs cannot open it.
- Non-founder accounts are rejected.
- Optional: `OPS_LOCAL_PASS` or `OPS_FOUNDER_TOKEN` in `.env.local`.
- Nothing in the Expo app links here.

## Activity

**Accounts** lists every registered member: name, location, profession, and phone (`/founder/accounts`).

**Activity** is a live log of Circle bonds, Known links, intros, and chats (`/founder/stats` → `activity`, or `/founder/activity`).

## Bugs tab

In-app **Profile → Report a bug** lands here. Use **Investigate** (agent triage), **Queue fix** (marks queued + shows suggested fix), then ship via Manual Deploy / `eas update` and **Mark fixed**.

## If Reports / Activity / Bugs look empty

Growth KPIs use `/founder/stats` (already on live API).  
Gate reports, activity, bug reports, and the accounts list need a **Manual Deploy** of circle-api. Until then Ops still loads; those tabs show a deploy notice.
