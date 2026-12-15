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

## If Reports look empty

Growth KPIs use `/founder/stats` (already on live API).  
Gate reports need a **Manual Deploy** of circle-api so `/founder/gate-reports` exists. Until then Ops still loads; Reports shows a deploy notice.
