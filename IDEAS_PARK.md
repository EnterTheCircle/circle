# Circle — Ideas park

Parking lot for product ideas that are **not approved to build yet**. Capture enough to reopen later; do not treat entries as shipping commitments.

When an idea is approved, move the decision into `PRODUCT_DECISIONS.md` and schedule work in `BUILD_ROADMAP.md`.

---

## Company domain — Dec 15, 2026

**Purchased:** `khannalabs.app` (Khanna Labs).

**Use for:** company one-pager, Privacy / Terms (`/privacy`, `/terms`), support email, seed invites. Product brand stays **Circle**; **Pulse** stays the warm reach-out channel.

**Ops next (Surya):**
1. Point DNS (A/CNAME) so `khannalabs.app` serves HTTPS.
2. Host `/privacy` and `/terms` (or proxy to circle-api until a real site exists).
3. App Store Connect → Privacy Policy URL = `https://khannalabs.app/privacy`.
4. Optional: `hello@khannalabs.app` or keep Gmail until mailbox is set up.

**Code:** app legal constants already target `khannalabs.app` — pages must be live before App Review.

---

## Build communities (Pulse rooms) — Dec 15, 2026

**Status:** Idea only. Parked.

**One-liner:** Open Pulse beyond 1:1 so someone can **build a community** — invite Circle people, set a single discussion topic, and block anything outside it.

**Shape (as captured)**

- Admin creates a community and writes **one sentence** that describes the topic of discussion.
- Admin invites people from **their Circle**; invitees **accept** (or decline) to join.
- In community settings, admin controls:
  - **Character limit** for messages (slider).
  - **Consecutive messages per user** before they must wait for others (slider) — same spirit as today’s 1:1 Pulse streak, but tunable per community.
- Anything **outside the topic sentence** is **blocked** (reuse / extend Pulse topic gating).

**Why it fits Circle**

- Keeps reactivation + warm paths; not a public feed.
- Membership still starts from Circle edges (trust), not open follow.
- Topic + consecutive limits keep rooms deliberate, same friction philosophy as Pulse.

**Open questions (when we unpark)**

- Who can create a community (anyone vs connectors only)?
- Visibility of the room outside members?
- Does leaving Circle remove community membership?
- Admin transfer / multi-admin?
- Retention of history if the community ends?

**Not next:** Seed launch + 1:1 Pulse/intros stay ahead of this.

---

## How to add an idea

Append a new `##` section with date, status **Idea only**, one-liner, shape bullets, and open questions. Keep founder jargon out of any future in-app copy.
