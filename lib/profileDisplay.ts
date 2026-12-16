/** Placeholder job titles we never show on a profile. */
export function realProfession(profession?: string | null) {
  const role = profession?.trim() || '';
  if (!role || /^(member|friend|invited|unknown|test)$/i.test(role)) return '';
  return role;
}

/** Profile relationship line: Circle vs a connection of a connection. */
export function profileRelationshipLabel(person: {
  degree?: number;
  layer?: string | null;
}): string {
  if (person.layer === 'known') return 'Known';
  if (person.degree === 1) return 'In Circle';
  if ((person.degree || 0) >= 2) return 'In your network';
  return '';
}

/** Profession and company, honoring a hidden profession. */
export function personWorkLine(person: {
  profession?: string | null;
  company?: string | null;
  showProfession?: boolean;
}) {
  if (person.showProfession === false) return '';
  const profession = realProfession(person.profession);
  const company = person.company?.trim() || '';
  if (profession && company) return `${profession} at ${company}`;
  return profession || company || '';
}

/** Build optional work line: "Designer at Stripe · NYC" — blanks omitted. */
export function profileWorkLine(profile: {
  profession?: string | null;
  company?: string | null;
  location?: string | null;
  showProfession?: boolean;
}) {
  const work = personWorkLine(profile);
  const location = profile.location?.trim() || '';
  return [work, location].filter(Boolean).join(' · ');
}
