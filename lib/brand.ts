/**
 * One Circle mark everywhere — homepage, sidebar, favicon.
 * Source asset: assets/images/coin/avatar.jpg (cyan network sphere).
 */
export const CIRCLE_MARK = require('../assets/images/coin/avatar.jpg');

export const BRAND = {
  name: 'CIRCLE',
  mark: CIRCLE_MARK,
  /** Classic locked line — use on Enter / center motive. */
  tagline: 'The world is more connected than you know.',
  close: 'Discover your Circle.',
} as const;
