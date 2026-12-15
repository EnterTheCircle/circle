/**
 * Two-layer model:
 * - Known ("Know them") — soft, unlimited, not intro bridges
 * - Circle ("Add to Circle") — mutual hard connection
 * Off-app people use "Send invite".
 */

export type CircleLayer = 'known' | 'circle';

export type ConnectionMethod =
  | 'ble'
  | 'qr'
  | 'phrase'
  | 'link'
  | 'contacts'
  | 'manual'
  | 'invite';

export type ConnectionRecord = {
  personId: string;
  layer: CircleLayer;
  method: ConnectionMethod;
  /** How / when they met — shown on intro context cards only. */
  howWeMet?: string;
  metAt?: number;
  lastReachedOutAt?: number;
  source?: 'contacts' | 'search' | 'manual' | 'invite';
};

/** Broad industry buckets for soft-add 2nd-degree teasers (Item 7). */
const TITLE_BUCKETS: { re: RegExp; label: string }[] = [
  { re: /engine|software|dev|product|design|data|ai|ml|tech/i, label: 'Tech' },
  { re: /financ|invest|bank|vc|private equity|hedge|accountant/i, label: 'Finance' },
  { re: /law|attorney|legal|counsel/i, label: 'Law' },
  { re: /medic|doctor|nurse|health|therapist|dentist/i, label: 'Healthcare' },
  { re: /market|brand|ads|growth|pr|media/i, label: 'Marketing' },
  { re: /real estate|realtor|broker|property/i, label: 'Real estate' },
  { re: /chef|restaurant|barista|food|hospitality|wine/i, label: 'Food & hospitality' },
  { re: /teach|professor|school|tutor|educat/i, label: 'Education' },
  { re: /art|music|film|photo|writer|creative|studio/i, label: 'Creative' },
  { re: /found|ceo|operat|consult/i, label: 'Business' },
];

export function coarseTitle(profession: string | undefined | null): string {
  const raw = (profession || '').trim();
  if (!raw) return 'Professional';
  for (const b of TITLE_BUCKETS) {
    if (b.re.test(raw)) return b.label;
  }
  return 'Professional';
}

export function isKnownLayer(person: { layer?: CircleLayer } | null | undefined): boolean {
  return person?.layer === 'known';
}

export function isCircleLayer(person: { layer?: CircleLayer } | null | undefined): boolean {
  return !person?.layer || person.layer === 'circle';
}

/**
 * Second-degree contacts are hard-add nodes: full name, role, city, and path.
 * Title-only soft-add teasers are not used for 2nd degree (Dec 5, 2026).
 * Ghost/confidential still applies when the person opted into those settings.
 */
export function asSecondDegreeNode<T extends {
  layer?: CircleLayer;
  via?: string;
  viaId?: string;
}>(person: T, viaName: string, viaId: string): T {
  return {
    ...person,
    layer: 'circle',
    via: viaName,
    viaId,
  };
}

export type InviteRewardState = {
  inviteeId: string;
  inviteeName: string;
  status: 'pending' | 'active' | 'rewarded';
  /**
   * Non-cash reconnection perk when invitee becomes active.
   * Never cash / gift cards. Never creates a Circle edge by itself.
   */
  reward: 'reconnect_perk';
  /** $5 cash each (inviter + invitee) when invitee is active — Pro month dropped Dec 5. */
  perk: 'cash_5_each' | 'circle_pro_month' | 'extra_intro_asks';
  unlockedAt?: number;
};

export function inviteeIsActive(opts: {
  verifiedPhone: boolean;
  profileComplete: boolean;
  hasReconnectOrIntro: boolean;
}): boolean {
  return opts.verifiedPhone && opts.profileComplete && opts.hasReconnectOrIntro;
}
