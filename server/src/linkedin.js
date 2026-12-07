/**
 * LinkedIn-ish profile match via OpenAI.
 *
 * Reality check: LinkedIn does not allow scraping, and ChatGPT cannot log into
 * LinkedIn. This endpoint asks the model for the best public-knowledge matches
 * so the client can offer "This is me" confirmations. For true LinkedIn import,
 * you need LinkedIn's official OAuth / Marketing Developer Platform access.
 *
 * Photo URLs: prefer a model-supplied public photoUrl; otherwise resolve via
 * unavatar.io from the LinkedIn vanity slug when present.
 */

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MAX_CANDIDATES = 8;

function linkedInSlug(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const m = raw.match(/linkedin\.com\/in\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]).replace(/\/$/, '') : '';
}

function photoFromSlug(slug) {
  if (!slug) return '';
  return `https://unavatar.io/linkedin/${encodeURIComponent(slug)}?fallback=false`;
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

  const system = `You help users prefill a social profile from public knowledge about LinkedIn-style professionals.
Return ONLY valid JSON with this shape:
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
      "linkedinUrl": "https://www.linkedin.com/in/… or empty string",
      "confidence": 0.0,
      "rationale": "one short sentence distinguishing this person"
    }
  ]
}
Rules:
- Return up to ${MAX_CANDIDATES} candidates when several people share a similar name, industry, or location — best match first.
- Include distinct similar people so the user can pick "is this you?" — do not collapse to one unless only one is plausible.
- Each candidate MUST include profession (title), company, and location when publicly knowable; use "" if unknown.
- photoUrl: only a real public image URL you are confident about; otherwise "".
- linkedinUrl: include a real public profile URL when known (helps photo fallback).
- confidence is 0–1.
- Never invent a private email or phone.
- Prefer fewer/empty candidates over fabricated identities.`;

  const user = `Find likely LinkedIn-profile matches for:
First name: ${firstName}
Last name: ${lastName}
Profession / role: ${profession || '(unknown)'}
Company: ${companyHint || '(unknown)'}
Location: ${location || '(unknown)'}

If several people could match, return a short list (up to ${MAX_CANDIDATES}) so the user can confirm.`;

  const res = await fetch(OPENAI_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.25,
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

  const mapped = Array.isArray(parsed.candidates)
    ? parsed.candidates.slice(0, MAX_CANDIDATES).map((c, i) => {
        const linkedinUrl = String(c.linkedinUrl || '').trim();
        const slug = linkedInSlug(linkedinUrl);
        const modelPhoto = String(c.photoUrl || '').trim();
        const photoUrl =
          modelPhoto ||
          (slug ? photoFromSlug(slug) : '');
        return {
          id: String(c.id || `li-${i + 1}`),
          name: String(c.name || `${firstName} ${lastName}`).trim(),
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
          linkedinUrl,
          confidence: Math.max(0, Math.min(1, Number(c.confidence) || 0)),
          rationale: String(c.rationale || '').trim(),
        };
      })
    : [];

  // Drop empty shells with no identifying work fields and no LinkedIn URL.
  const candidates = mapped.filter(
    (c) => c.name && (c.profession || c.company || c.location || c.linkedinUrl || c.photoUrl)
  );

  return {
    source: 'openai',
    warning:
      'Matches are model suggestions from public knowledge — not a live LinkedIn scrape. Confirm before saving.',
    candidates,
  };
}
