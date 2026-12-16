/**
 * Two-layer model — plain language for members.
 * Known = saved from contacts (phone identity)
 * Circle = mutual Known, or phrase / QR / invite when only one side saved the other.
 * Both Known → Circle lands automatically.
 */

export const ADD_COPY = {
  knowThem: 'Save as Known',
  knownLayer: 'Known',
  knownSection: 'Known',
  knowThemBlurb:
    'Save people from your contacts (matched by phone). When they join Circle, you’ll be notified.',

  addToCircle: 'Add to Circle',
  circleSection: 'Circle',
  addToCircleBlurb: 'If you both save each other as Known, Circle lands on its own. Otherwise use phrase, QR, or invite.',

  sendInvite: 'Invite',
  sendInviteBlurb:
    'Share your invite. They’re saved as Known for you; when they join and save you back, Circle lands.',
  rowAdd: 'Add',

  makeMutual: 'Add to Circle',
  makeMutualBlurb:
    'If you both save each other as Known, Circle lands automatically. If only one of you saved the other, use phrase / QR / invite.',

  softLabel: 'Known',
  hardLabel: 'Circle',
  softHint: 'Saved · matched by phone',
  hardHint: 'Mutual Known, or phrase / QR / invite',

  explainerTitle: 'Known or Circle?',
  explainerLead:
    'Known is people you’ve saved from contacts. If you both save each other, Circle lands automatically. Otherwise use phrase, QR, or invite.',

  inviteLandsInKnown: 'Invites start as Known. If they save you back, Circle lands automatically.',
  reconnectPerk: 'When they join, you’ll be notified. Save each other as Known to land in Circle.',
} as const;
