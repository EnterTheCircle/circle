/** Placeholder job titles we never show on a profile. */
export function realProfession(profession?: string | null) {
  const role = profession?.trim() || '';
  if (!role || /^member$/i.test(role)) return '';
  return role;
}

/** Build optional work line: "Designer at Stripe · NYC" — blanks omitted. */
export function profileWorkLine(profile: {
  profession?: string | null;
  company?: string | null;
  location?: string | null;
}) {
  const profession = realProfession(profile.profession);
  const company = profile.company?.trim() || '';
  const location = profile.location?.trim() || '';
  const work =
    profession && company
      ? `${profession} at ${company}`
      : profession || company || '';
  return [work, location].filter(Boolean).join(' · ');
}
