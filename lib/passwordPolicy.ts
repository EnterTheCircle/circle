/** New passwords: longer than 12, shorter than 24, and at least one special character. */
export const PASSWORD_MIN_EXCLUSIVE = 12;
export const PASSWORD_MAX_EXCLUSIVE = 24;

export const PASSWORD_REJECTED = 'That password won’t work. Try a different one.';

export type PasswordChecks = {
  longEnough: boolean;
  shortEnough: boolean;
  hasSpecial: boolean;
};

export function passwordChecks(password: string): PasswordChecks {
  const value = String(password || '');
  return {
    longEnough: value.length > PASSWORD_MIN_EXCLUSIVE,
    shortEnough: value.length > 0 && value.length < PASSWORD_MAX_EXCLUSIVE,
    hasSpecial: /[^A-Za-z0-9]/.test(value),
  };
}

export function passwordMeetsPolicy(password: string) {
  const c = passwordChecks(password);
  return c.longEnough && c.shortEnough && c.hasSpecial;
}

export function passwordPolicyError(password: string) {
  return passwordMeetsPolicy(password) ? null : PASSWORD_REJECTED;
}

export const PASSWORD_REQUIREMENTS: { key: keyof PasswordChecks; label: string }[] = [
  { key: 'longEnough', label: 'More than 12 characters' },
  { key: 'shortEnough', label: 'Fewer than 24 characters' },
  { key: 'hasSpecial', label: 'At least one special character' },
];
