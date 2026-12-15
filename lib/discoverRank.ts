import type { Person } from '@/constants/mockData';

export type RankedPerson = Person & { relevance: number; matchReasons: string[] };

function norm(s: string) {
  return s.trim().toLowerCase();
}

function tokens(q: string) {
  return norm(q)
    .split(/[\s,/;|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1);
}

/**
 * Score people against a search query. Higher = more relevant.
 * Profession / role hits rank above location and soft interest matches.
 */
export function rankDiscoverResults(people: Person[], query: string): RankedPerson[] {
  const q = norm(query);
  const parts = tokens(query);
  if (!q) {
    return people.map((p) => ({ ...p, relevance: p.degree === 1 ? 5 : 1, matchReasons: [] }));
  }

  const scored = people.map((p) => {
    let score = 0;
    const reasons: string[] = [];
    const name = norm(p.name || '');
    const profession = norm(p.profession || '');
    const location = norm(p.location || '');
    const interests = (p.interests || []).map(norm);

    if (profession === q) {
      score += 100;
      reasons.push(`Exact role · ${p.profession}`);
    } else if (profession.includes(q) || q.includes(profession)) {
      score += 70;
      reasons.push(`Role · ${p.profession}`);
    }

    if (name === q) {
      score += 90;
      reasons.push('Exact name');
    } else if (name.includes(q)) {
      score += 55;
      reasons.push('Name match');
    }

    if (location === q) {
      score += 45;
      reasons.push(`Location · ${p.location}`);
    } else if (location.includes(q) || q.includes(location)) {
      score += 28;
      reasons.push(`Near · ${p.location}`);
    }

    for (const interest of interests) {
      if (interest === q) {
        score += 35;
        reasons.push(`Interest · ${interest}`);
        break;
      }
      if (interest.includes(q) || q.includes(interest)) {
        score += 18;
        reasons.push(`Interest · ${interest}`);
        break;
      }
    }

    for (const t of parts) {
      if (t.length < 2) continue;
      if (profession.includes(t)) score += 12;
      if (name.includes(t)) score += 8;
      if (location.includes(t)) score += 6;
      if (interests.some((i) => i.includes(t))) score += 4;
    }

    if (p.degree === 1) score += 8;
    else if (p.degree === 2) score += 3;

    return { ...p, relevance: score, matchReasons: reasons.slice(0, 2) };
  });

  return scored
    .filter((p) => p.relevance > 0)
    .sort((a, b) => b.relevance - a.relevance || (a.name || '').localeCompare(b.name || ''));
}
