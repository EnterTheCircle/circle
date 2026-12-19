/**
 * One place for OpenAI chat calls. GPT-4 family models shut down Jan 14 2027;
 * gpt-6-luna rejects `max_tokens` and needs `reasoning_effort: 'none'` for temperature.
 */
export const DEFAULT_MODEL = 'gpt-6-luna';
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

export function llmModel() {
  return String(process.env.OPENAI_MODEL || '').trim() || DEFAULT_MODEL;
}

/** Legacy GPT-4 family takes max_tokens and no reasoning_effort. */
function isLegacyModel(model) {
  return /^gpt-4/i.test(model);
}

export function chatBody({ model = llmModel(), system, user, maxTokens, temperature = 0, json = true }) {
  const body = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
  if (json) body.response_format = { type: 'json_object' };
  if (isLegacyModel(model)) {
    body.temperature = temperature;
    if (maxTokens) body.max_tokens = maxTokens;
  } else {
    body.reasoning_effort = 'none';
    body.temperature = temperature;
    if (maxTokens) body.max_completion_tokens = maxTokens;
  }
  return body;
}

/**
 * Returns parsed JSON (or text when json=false), or null on any failure.
 * Failures are logged so a model shutdown can't silently degrade a gate.
 */
export async function chatJSON({ system, user, maxTokens, temperature = 0, timeoutMs = 8000, json = true, tag = 'llm' }) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = llmModel();
  let res;
  try {
    res = await fetch(OPENAI_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(chatBody({ model, system, user, maxTokens, temperature, json })),
    });
  } catch (err) {
    console.warn(`[${tag}] ${model} request failed: ${err?.name || 'error'} ${err?.message || ''}`.trim());
    return null;
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      /* ignore */
    }
    console.warn(`[${tag}] ${model} HTTP ${res.status} ${detail}`);
    return null;
  }
  let data;
  try {
    data = await res.json();
  } catch {
    console.warn(`[${tag}] ${model} unreadable response`);
    return null;
  }
  const content = data?.choices?.[0]?.message?.content || '';
  if (!json) return content;
  try {
    return JSON.parse(content || '{}');
  } catch {
    console.warn(`[${tag}] ${model} non-JSON answer`);
    return null;
  }
}
