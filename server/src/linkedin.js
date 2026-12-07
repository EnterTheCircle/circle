/**
 * LinkedIn-ish profile match via OpenAI (ChatGPT-style public knowledge).
 *
 * No LinkedIn API / login scrape. Primary gate: name + company/affiliation match.
 * Secondary: structurally valid LinkedIn vanity URL (never invent URLs).
 * Web/unavatar evidence boosts rank but is not a hard reject when name+company match.
 */

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MAX_CANDIDATES = 8;

const FAKE_SLUG =
  /^(test|sample|example|placeholder|unknown|n-?a|user|profile)([-_]|$)/i;
const FAKE_SLUG_TAIL =
  /[-_](123456789|123456|000000|xxxxxx|yyy+|fake|dummy|nyc|sf|london|ny|la|stanford|research|goldman|sachs|microsoft|google|meta|amazon|apple)$/i;
/** Patterned vanities like firstname-lastname-company without web/avatar evidence. */
const PATTERNED_AFFILIATION_SLUG =
  /^[a-z]+[-_][a-z]+[-_](stanford|research|lab|goldman|sachs|university|microsoft|google|meta|amazon|apple|nyc|sf|london|ny|la)\d*$/i;

const IMPORT_ACTION = {
  type: 'import_profile',
  label: 'Import profile',
  enabled: true,
};

function linkedInSlug(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const m = raw.match(/linkedin\.com\/in\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]).replace(/\/$/, '') : '';
}

function normalizeLinkedInUrl(url) {
  const slug = linkedInSlug(url);
  if (!slug) return '';
  return `https://www.linkedin.com/in/${slug}/`;
}

function isStructurallyValidSlug(slug) {
  if (!slug || slug.length < 3 || slug.length > 100) return false;
  if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/.test(slug)) return false;
  if (!/[a-zA-Z]/.test(slug)) return false;
  if (FAKE_SLUG.test(slug) || FAKE_SLUG_TAIL.test(slug)) return false;
  // Reject digit dumps / patterned fakes: name-123456, trailing 4+ digits.
  if (/\d{5,}/.test(slug) || /-\d{4,}$/.test(slug)) return false;
  const digits = (slug.match(/\d/g) || []).length;
  if (digits >= 4 && digits / slug.length >= 0.25) return false;
  return true;
}

function photoFromSlug(slug) {
  if (!slug) return '';
  return `https://unavatar.io/linkedin/${encodeURIComponent(slug)}?fallback=false`;
}

function looksLikeFakePhotoUrl(url) {
  const u = String(url || '').toLowerCase();
  if (!u.startsWith('http')) return true;
  if (/abcdefg|placeholder|example\.com|1{6,}|0{6,}/i.test(u)) return true;
  return false;
}

function normText(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(s) {
  return normText(s)
    .split(' ')
    .filter((t) => t.length > 1);
}

function nameTokensMatch(queryName, candidateName) {
  const q = tokens(queryName);
  const c = tokens(candidateName);
  if (q.length < 2 || c.length < 1) return 0;
  const first = q[0];
  const last = q[q.length - 1];
  const hasFirst = c.some((t) => t === first || t.startsWith(first) || first.startsWith(t));
  const hasLast = c.some((t) => t === last || t.startsWith(last) || last.startsWith(t));
  if (hasFirst && hasLast) return 1;
  if (hasLast && c.some((t) => t[0] === first[0])) return 0.7; // initial + last
  if (hasLast) return 0.45;
  if (hasFirst) return 0.25;
  return 0;
}

/** Soft affiliation overlap: profession / company / headline / location. */
function affiliationScore(queryBits, candidateBits) {
  const qTokens = new Set(
    queryBits
      .flatMap((b) => tokens(b))
      .filter((t) => t.length > 2 && !['the', 'and', 'for', 'lab', 'inc', 'llc'].includes(t))
  );
  if (qTokens.size === 0) return 0.35; // no affiliation hint → neutral, don't block

  const cTokens = new Set(candidateBits.flatMap((b) => tokens(b)));
  let hits = 0;
  for (const t of qTokens) {
    for (const ct of cTokens) {
      if (ct === t || ct.includes(t) || t.includes(ct)) {
        hits += 1;
        break;
      }
    }
  }
  const ratio = hits / qTokens.size;
  // Stanford Research Lab vs Stanford University / Research — partial credit OK
  if (hits >= 1) return Math.min(1, 0.4 + ratio * 0.6);
  return 0;
}

/**
 * Discover real public LinkedIn profile URLs via DuckDuckGo (no fabrication).
 * Used when the model omits URLs or only offers patterned guess-slugs.
 */
async function discoverLinkedInUrls(personName, affiliation) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const found = [];
  try {
    const q = encodeURIComponent(
      `${personName} ${affiliation || ''} site:linkedin.com/in`.trim()
    );
    const url = `https://html.duckduckgo.com/html/?q=${q}`;
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
    });
    if (!res.ok) return found;
    const html = await res.text();
    const re = /linkedin\.com\/in\/([a-zA-Z0-9][a-zA-Z0-9_-]{1,98}[a-zA-Z0-9])/gi;
    const seen = new Set();
    let m;
    while ((m = re.exec(html)) && found.length < MAX_CANDIDATES) {
      const slug = decodeURIComponent(m[1]).replace(/\/$/, '');
      if (!isStructurallyValidSlug(slug)) continue;
      const key = slug.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(normalizeLinkedInUrl(slug.includes('linkedin.com') ? slug : `https://www.linkedin.com/in/${slug}/`));
    }
  } catch {
    /* empty */
  } finally {
    clearTimeout(timer);
  }
  return found;
}

/**
 * Soft evidence only — boosts rank, never a hard reject on its own.
 */
async function webEvidenceForSlug(slug, personName) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const q = encodeURIComponent(`"${slug}" site:linkedin.com/in ${personName}`);
    const url = `https://html.duckduckgo.com/html/?q=${q}`;
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
    });
    if (!res.ok) return false;
    const html = (await res.text()).toLowerCase();
    const needle = `linkedin.com/in/${slug.toLowerCase()}`;
    return html.includes(needle);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function unavatarSuggestsReal(slug) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(photoFromSlug(slug), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { Accept: 'image/*,*/*' },
    });
    if (!res.ok) return false;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    return ctype.startsWith('image/');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * URL check: structure required. Web/unavatar soft-boost rank.
 * Patterned affiliation slugs (name-company) need web OR avatar evidence —
 * otherwise they are treated as fabricated vanities.
 */
async function assessCandidateUrl(rawUrl, personName) {
  const linkedinUrl = normalizeLinkedInUrl(rawUrl);
  const slug = linkedInSlug(linkedinUrl);
  if (!isStructurallyValidSlug(slug)) {
    return { ok: false, linkedinUrl: '', slug: '', urlEvidence: 'none' };
  }
  const [webHit, avatarHit] = await Promise.all([
    webEvidenceForSlug(slug, personName),
    unavatarSuggestsReal(slug),
  ]);
  const patterned = PATTERNED_AFFILIATION_SLUG.test(slug);
  if (patterned && !webHit && !avatarHit) {
    return { ok: false, linkedinUrl: '', slug: '', urlEvidence: 'rejected_pattern' };
  }
  let urlEvidence = 'structural';
  if (webHit && avatarHit) urlEvidence = 'web+avatar';
  else if (webHit) urlEvidence = 'web';
  else if (avatarHit) urlEvidence = 'avatar';
  return { ok: true, linkedinUrl, slug, urlEvidence, webHit, avatarHit };
}

function matchStrength({ nameScore, affScore, modelConfidence, urlEvidence }) {
  let score = nameScore * 0.45 + affScore * 0.35 + Math.max(0, Math.min(1, modelConfidence)) * 0.1;
  if (urlEvidence === 'web+avatar') score += 0.1;
  else if (urlEvidence === 'web' || urlEvidence === 'avatar') score += 0.06;
  else score += 0.02; // structural only — still allowed when name+aff match
  return Math.max(0, Math.min(1, score));
}

/**
 * @param {{ firstName: string, lastName: string, profession?: string, location?: string, company?: string }} input
 * @returns {Promise<{ candidates: object[], warning?: string, source: string }>}
 */
export async function lookupLinkedInMatches(input) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('OPENAI_API_KEY is not configured on the server.');
    err.code = 'NO_OPENAI_KEY';
    throw err;
  }

  const firstName = String(input.firstName || '').trim();
  const lastName = String(input.lastName || '').trim();
  const profession = String(input.profession || '').trim();
  const location = String(input.location || '').trim();
  const companyHint = String(input.company || '').trim();

  if (!firstName || !lastName) {
    const err = new Error('First and last name are required.');
    err.code = 'BAD_INPUT';
    throw err;
  }

  const system = `You help a signup flow find LinkedIn people the way ChatGPT would — return the best real public matches for a name + role/affiliation, ranked by fit.
Return ONLY valid JSON:
{
  "candidates": [
    {
      "id": "string",
      "name": "Full Name",
      "firstName": "string",
      "lastName": "string",
      "profession": "role / title",
      "company": "current company or organization / lab / school",
      "location": "City, Region",
      "headline": "short LinkedIn-style headline",
      "photoUrl": "https://… public headshot URL if known, else empty string",
      "interests": ["…"],
      "languages": ["English"],
      "linkedinUrl": "https://www.linkedin.com/in/real-vanity-slug",
      "confidence": 0.0,
      "rationale": "one short sentence on why this person matches"
    }
  ]
}
MATCHING (primary): Prefer people whose name matches and whose company, lab, school, or headline aligns with the query affiliation (close variants OK, e.g. "Stanford Research Lab" ≈ Stanford / research lab roles).
RANKING: Best match first. Return up to ${MAX_CANDIDATES} distinct real people when several are plausible — not just one.
URL RULES (anti-fabrication):
- NEVER invent, guess, or pattern-generate LinkedIn vanity URLs (no name-123456, name-nyc, placeholders).
- Only include linkedinUrl when you believe that exact public linkedin.com/in/… profile is real from your knowledge.
- If you know the person but not a real vanity URL, omit that candidate.
- If you know no real profiles, return {"candidates":[]}. Empty is better than a guessed URL.
Other: photoUrl only if real; confidence 0–1; never invent email or phone.`;

  const user = `Find LinkedIn profile matches (ChatGPT-style; ranked list):
First name: ${firstName}
Last name: ${lastName}
Profession / role / affiliation: ${profession || '(unknown)'}
Company: ${companyHint || '(unknown)'}
Location: ${location || '(unknown)'}

Return ranked JSON candidates with name, headline, company/affiliation, and real LinkedIn URLs only. Include every plausible match you are confident about — close affiliation wording is fine.`;

  const res = await fetch(OPENAI_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`OpenAI request failed (${res.status}). ${text.slice(0, 200)}`);
    err.code = 'OPENAI_HTTP';
    throw err;
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '{}';
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    parsed = { candidates: [] };
  }

  const personName = `${firstName} ${lastName}`.trim();
  const queryAffBits = [profession, companyHint, location].filter(Boolean);
  const affiliation = [profession, companyHint].filter(Boolean).join(' ');

  // Discover real indexed LinkedIn URLs (never invent); merge with model suggestions.
  const discoveredUrls = await discoverLinkedInUrls(personName, affiliation);
  const rawList = Array.isArray(parsed.candidates)
    ? parsed.candidates.slice(0, MAX_CANDIDATES)
    : [];
  const seenSlugs = new Set(
    rawList.map((c) => linkedInSlug(c.linkedinUrl).toLowerCase()).filter(Boolean)
  );
  for (const url of discoveredUrls) {
    const slug = linkedInSlug(url).toLowerCase();
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    rawList.push({
      id: `web-${seenSlugs.size}`,
      name: personName,
      firstName,
      lastName,
      profession,
      company: companyHint || '',
      location,
      headline: affiliation || '',
      photoUrl: '',
      interests: [],
      languages: ['English'],
      linkedinUrl: url,
      confidence: 0.55,
      rationale: 'Found via public web index for this name and affiliation.',
    });
  }

  const scored = [];
  for (let i = 0; i < rawList.length; i++) {
    const c = rawList[i];
    const urlCheck = await assessCandidateUrl(c.linkedinUrl, personName);
    // Still never return invented / malformed URLs.
    if (!urlCheck.ok) continue;

    const name = String(c.name || personName).trim();
    if (!name) continue;

    const nameScore = nameTokensMatch(personName, name);
    // Require a meaningful name match — drop wrong people.
    if (nameScore < 0.45) continue;

    const company = String(c.company || companyHint || '').trim();
    const headline = String(c.headline || c.profession || '').trim();
    const candProfession = String(c.profession || profession || '').trim();
    const candLocation = String(c.location || location || '').trim();
    const affScore = affiliationScore(queryAffBits, [
      company,
      headline,
      candProfession,
      candLocation,
    ]);

    // With affiliation hints: require some name+affiliation fit.
    // Without hints: name + structural URL is enough.
    const hasAffHint = queryAffBits.length > 0;
    if (hasAffHint && nameScore < 0.7 && affScore < 0.35) continue;
    if (hasAffHint && affScore === 0 && nameScore < 1) {
      // Name exact-ish but zero affiliation overlap — keep lower-ranked if model is confident.
      const modelConf = Number(c.confidence) || 0;
      if (modelConf < 0.55) continue;
    }

    const modelConfidence = Math.max(0, Math.min(1, Number(c.confidence) || 0));
    const strength = matchStrength({
      nameScore,
      affScore: hasAffHint ? affScore : 0.5,
      modelConfidence,
      urlEvidence: urlCheck.urlEvidence,
    });

    const modelPhoto = String(c.photoUrl || '').trim();
    const photoUrl = !looksLikeFakePhotoUrl(modelPhoto)
      ? modelPhoto
      : photoFromSlug(urlCheck.slug);

    scored.push({
      id: String(c.id || `li-${scored.length + 1}`),
      name,
      firstName: String(c.firstName || firstName).trim(),
      lastName: String(c.lastName || lastName).trim(),
      profession: candProfession,
      company,
      location: candLocation,
      headline,
      photoUrl,
      interests: Array.isArray(c.interests)
        ? c.interests.map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
        : [],
      languages: Array.isArray(c.languages)
        ? c.languages.map((x) => String(x).trim()).filter(Boolean).slice(0, 6)
        : ['English'],
      linkedinUrl: urlCheck.linkedinUrl,
      confidence: strength,
      matchScore: Math.round(strength * 100) / 100,
      urlEvidence: urlCheck.urlEvidence,
      rationale: String(c.rationale || '').trim(),
      // Frontend affordance: Import profile CTA / action wiring
      action: { ...IMPORT_ACTION },
      actions: [{ ...IMPORT_ACTION }],
    });
  }

  scored.sort((a, b) => b.matchScore - a.matchScore || b.confidence - a.confidence);

  return {
    source: 'openai',
    warning:
      scored.length === 0
        ? 'No matching LinkedIn profiles found with a real URL. Try a more specific affiliation, or enter your LinkedIn handle manually.'
        : 'Ranked matches from OpenAI public knowledge (name + affiliation). Confirm before importing — not a LinkedIn scrape.',
    candidates: scored,
  };
}
