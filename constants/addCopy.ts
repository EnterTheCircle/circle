/**
 * Two-layer model — plain language.
 * Known = soft-add on your map (not mutual yet)
 * Circle = hard-add, both confirmed
 */

export const ADD_COPY = {
  knowThem: 'Save as Known',
  knownLayer: 'Known',
  knownSection: 'Known — on your map, not mutual yet',
  knowThemBlurb:
    'Save them from contacts. They’re Known to you only — not in Circle until you both confirm.',

  addToCircle: 'Add to Circle',
  circleSection: 'Circle — both confirmed',
  addToCircleBlurb: 'Confirm together with a phrase or QR.',

  sendInvite: 'Invite',
  sendInviteBlurb: 'They’re not on Circle yet. Share the App Store link.',
  rowAdd: 'Add',

  makeMutual: 'Add to Circle',
  makeMutualBlurb: 'Confirm together to move Known → Circle.',

  softLabel: 'Known',
  hardLabel: 'Circle',
  softHint: 'On your map only — not mutual',
  hardHint: 'Mutual · both confirmed',

  explainerTitle: 'Known or Circle?',
  explainerLead: 'Known is soft. Circle is mutual — both of you confirm.',

  inviteLandsInKnown: 'Invites start as Known. Circle needs both of you to confirm.',
  reconnectPerk: 'When they become active, you both unlock a reconnection perk.',
} as const;
