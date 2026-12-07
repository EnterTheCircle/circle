/** Normalize a pasted LinkedIn vanity / URL into a clean username slug. */
export function normalizeLinkedInHandle(raw: string) {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/^@/, '');
  const fromUrl = s.match(/linkedin\.com\/in\/([^/?#\s]+)/i);
  if (fromUrl) s = fromUrl[1];
  s = decodeURIComponent(s).replace(/\/+$/, '');
  // Vanity usernames are letters, numbers, hyphens.
  s = s.replace(/[^a-zA-Z0-9_-]/g, '');
  return s.slice(0, 100);
}

export function linkedInProfileUrl(handle: string) {
  const slug = normalizeLinkedInHandle(handle);
  return slug ? `https://www.linkedin.com/in/${slug}` : '';
}

export function handleFromLinkedInUrl(url: string) {
  return normalizeLinkedInHandle(url);
}

/** Soft name guess from a vanity slug — used until the user confirms a profile. */
export function namesFromLinkedInHandle(handle: string) {
  const slug = normalizeLinkedInHandle(handle);
  const parts = slug.split(/[-_]+/).filter(Boolean);
  const title = (s: string) =>
    s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
  if (parts.length >= 2) {
    return { firstName: title(parts[0]), lastName: parts.slice(1).map(title).join(' ') };
  }
  if (parts.length === 1) {
    return { firstName: title(parts[0]), lastName: 'Member' };
  }
  return { firstName: 'New', lastName: 'Member' };
}
