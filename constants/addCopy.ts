/**
 * Two-layer model — plain language.
 * Known = soft-add from contacts (phone identity)
 * Circle = hard-add via phrase / QR / link
 * Both Known → one-sided proof finishes Circle; otherwise both sides act.
 */

export const ADD_COPY = {
  knowThem: 'Save as Known',
  knownLayer: 'Known',
  knownSection: 'Known — soft added',
  knowThemBlurb:
    'Soft-add from contacts (matched by phone). When they join Circle, you’ll be notified.',

  addToCircle: 'Add to Circle',
  circleSection: 'Circle — deliberate connect',
  addToCircleBlurb: 'Phrase, QR, or link. Easier when you’re both already Known.',

  sendInvite: 'Invite',
  sendInviteBlurb:
    'Share your invite. They’re soft-added for you; when they join, you’re on their Known.',
  rowAdd: 'Add',

  makeMutual: 'Add to Circle',
  makeMutualBlurb:
    'If you’re both Known, either of you finishes with phrase / QR / link. If not, both confirm.',

  softLabel: 'Known',
  hardLabel: 'Circle',
  softHint: 'Soft added · matched by phone',
  hardHint: 'Deliberate · phrase, QR, or link',

  explainerTitle: 'Known or Circle?',
  explainerLead:
    'Known is a soft add from your contacts. Circle is deliberate. Both Known → one proof. Otherwise both sides.',

  inviteLandsInKnown: 'Invites start as Known. Circle still needs a phrase, QR, or link.',
  reconnectPerk: 'When they join, you’ll be notified to add them to Circle.',
} as const;
