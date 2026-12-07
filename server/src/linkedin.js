/**
 * LinkedIn-ish profile match via OpenAI (ChatGPT-style public knowledge).
 *
 * No LinkedIn API / login scrape. The model must only return LinkedIn vanity URLs
 * it is confident are real; we then structurally verify (and soft-check reachability)
 * before returning candidates. Empty list is preferred over fabricated URLs.
 *
 * Photo URLs: model photoUrl when present; else unavatar.io from a verified slug.
 */

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MAX_CANDIDATES = 8;

const FAKE_SLUG =
  /^(test|sample|example|placeholder|unknown|n-?a|user|profile)([-_]|$)/i;
const FAKE_SLUG_TAIL =
  /[-_](123456789|123456|000000|xxxxxx|yyy+|fake|dummy|nyc|sf|london|ny|la)$/i;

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

/**
 * Evidence check: slug must appear on the public web (DuckDuckGo HTML),
 * because LinkedIn bot-walls both real and fake URLs the same way.
 */
async function webEvidenceForSlug(slug, personName) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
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

/**
 * Unavatar often 404s for nonexistent LinkedIn vanities when fallback=false.
 */
async function unavatarSuggestsReal(slug) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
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

async function verifyCandidateUrl(rawUrl, personName) {
  const linkedinUrl = normalizeLinkedInUrl(rawUrl);
  const slug = linkedInSlug(linkedinUrl);
  if (!isStructurallyValidSlug(slug)) {
    return { ok: false, linkedinUrl: '', slug: '' };
  }
  // Require independent evidence: web index hit OR unavatar image for the slug.
  const [webHit, avatarHit] = await Promise.all([
    webEvidenceForSlug(slug, personName),
    unavatarSuggestsReal(slug),
  ]);
  if (!webHit && !avatarHit) {
    return { ok: false, linkedinUrl: '', slug: '' };
  }
  return { ok: true, linkedinUrl, slug };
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

  const system = `You help a signup flow find the correct LinkedIn person — the same way ChatGPT would if asked "who is this person on LinkedIn?".
Return ONLY valid JSON:
{
  "candidates": [
    {
      "id": "string",
      "name": "Full Name",
      "firstName": "string",
      "lastName": "string",
      "profession": "role / title",
      "company": "current company or organization",
      "location": "City, Region",
      "headline": "short LinkedIn-style headline",
      "photoUrl": "https://… public headshot URL if known, else empty string",
      "interests": ["…"],
      "languages": ["English"],
      "linkedinUrl": "https://www.linkedin.com/in/real-vanity-slug",
      "confidence": 0.0,
      "rationale": "one short sentence; say why this URL is real"
    }
  ]
}
CRITICAL URL RULES (non-negotiable):
- NEVER fabricate, invent, guess, or pattern-generate LinkedIn URLs.
- NEVER invent vanity slugs (no name-123456789, name-london, name-sf, name-nyc, placeholders).
- Only include linkedinUrl when you are confident that exact public profile URL exists.
- If you are not sure of a real linkedin.com/in/… URL, OMIT that candidate entirely.
- If you cannot name any confident real profiles, return {"candidates":[]}.
- Empty list is always better than a guessed URL.
Other rules:
- Up to ${MAX_CANDIDATES} distinct people, best match first.
- Include profession, company, location, headline when known; "" if unknown.
- photoUrl only if a real public image URL; otherwise "".
- confidence 0–1; never invent email or phone.`;

  const user = `Find confident LinkedIn profile matches (ChatGPT-style public knowledge only):
First name: ${firstName}
Last name: ${lastName}
Profession / role: ${profession || '(unknown)'}
Company: ${companyHint || '(unknown)'}
Location: ${location || '(unknown)'}

Return JSON candidates with real name, headline, company, and ONLY verified-known LinkedIn URLs. If unsure of any URL, return an empty candidates array.`;

  const res = await fetch(OPENAI_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.1,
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

  const rawList = Array.isArray(parsed.candidates)
    ? parsed.candidates.slice(0, MAX_CANDIDATES)
    : [];

  const personName = `${firstName} ${lastName}`.trim();
  const verified = [];
  for (let i = 0; i < rawList.length; i++) {
    const c = rawList[i];
    const check = await verifyCandidateUrl(c.linkedinUrl, personName);
    if (!check.ok) continue;

    const modelPhoto = String(c.photoUrl || '').trim();
    const photoUrl = !looksLikeFakePhotoUrl(modelPhoto)
      ? modelPhoto
      : photoFromSlug(check.slug);
    const name = String(c.name || personName).trim();
    if (!name) continue;

    verified.push({
      id: String(c.id || `li-${verified.length + 1}`),
      name,
      firstName: String(c.firstName || firstName).trim(),
      lastName: String(c.lastName || lastName).trim(),
      profession: String(c.profession || profession || '').trim(),
      company: String(c.company || companyHint || '').trim(),
      location: String(c.location || location || '').trim(),
      headline: String(c.headline || c.profession || '').trim(),
      photoUrl,
      interests: Array.isArray(c.interests)
        ? c.interests.map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
        : [],
      languages: Array.isArray(c.languages)
        ? c.languages.map((x) => String(x).trim()).filter(Boolean).slice(0, 6)
        : ['English'],
      linkedinUrl: check.linkedinUrl,
      confidence: Math.max(0, Math.min(1, Number(c.confidence) || 0)),
      rationale: String(c.rationale || '').trim(),
    });
  }

  return {
    source: 'openai',
    warning:
      verified.length === 0
        ? 'No confident LinkedIn profile URLs found. We only return URLs we can verify — try a more specific profession or company.'
        : 'Matches from OpenAI public knowledge with URL verification — not a LinkedIn scrape. Confirm before saving.',
    candidates: verified,
  };
}
