/**
 * Two-layer model — plain language for members.
 * Known = saved from contacts (phone identity)
 * Circle = deliberate connect via phrase / QR / invite
 * Both Known → one proof finishes Circle; otherwise both sides act.
 */

export const ADD_COPY = {
  knowThem: 'Save as Known',
  knownLayer: 'Known',
  knownSection: 'Known',
  knowThemBlurb:
    'Save people from your contacts (matched by phone). When they join Circle, you’ll be notified.',

  addToCircle: 'Add to Circle',
  circleSection: 'Circle',
  addToCircleBlurb: 'Phrase, QR, or invite. Faster when you’re both already Known.',

  sendInvite: 'Invite',
  sendInviteBlurb:
    'Share your invite. They’re saved as Known for you; when they join, you’re on their Known.',
  rowAdd: 'Add',

  makeMutual: 'Add to Circle',
  makeMutualBlurb:
    'If you’re both Known, either of you finishes with phrase / QR / invite. If not, both confirm.',

  softLabel: 'Known',
  hardLabel: 'Circle',
  softHint: 'Saved · matched by phone',
  hardHint: 'Deliberate · phrase, QR, or invite',

  explainerTitle: 'Known or Circle?',
  explainerLead:
    'Known is people you’ve saved from contacts. Circle is deliberate. Both Known → one proof. Otherwise both sides confirm.',

  inviteLandsInKnown: 'Invites start as Known. Circle still needs a phrase, QR, or invite confirm.',
  reconnectPerk: 'When they join, you’ll be notified to add them to Circle.',
} as const;
