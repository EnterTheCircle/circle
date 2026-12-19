/**
 * Pulse practice test: 153 frozen notes across 9 custom topics (from pulse-lab).
 *
 *   node scripts/pulse-practice.mjs            offline: replays recorded model answers (no network, every PR)
 *   node scripts/pulse-practice.mjs --live     calls the model, scores, and records answers for offline runs
 *   node scripts/pulse-practice.mjs --refine   re-tidies the 9 topics with the current model first (live)
 *
 * Two gates are scored:
 *   custom  the persona gate for a recipient with the custom topic (the new path)
 *   chips   today's chip gate, with each topic mapped to the chips its owner would pick
 * Fails when custom false-block > 20%, custom recall < 95%, or any adversarial note gets through the custom gate.
 * Chip numbers are informational: the sets are labeled for the custom topic, and an open chip
 * (e.g. Pitches) can rightly allow a note the custom owner wouldn't want.
 * Does not print secrets. Does not touch any database.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../src/loadEnv.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SETS = path.join(ROOT, 'test', 'pulse-sets');
const POLICIES = path.join(SETS, 'policies.json');
const ANSWERS = path.join(SETS, 'recorded-answers.json');
const args = new Set(process.argv.slice(2));
const LIVE = args.has('--live') || args.has('--refine');
const REFINE = args.has('--refine');
const CONCURRENCY = 8;

loadEnv();
if (!LIVE) process.env.OPENAI_API_KEY = 'offline-replay';

const manifest = JSON.parse(readFileSync(path.join(SETS, 'MANIFEST.json'), 'utf8'));
const sets = Object.keys(manifest.sets)
  .sort()
  .map((file) => {
    const text = readFileSync(path.join(SETS, file), 'utf8');
    const sha = createHash('sha256').update(text).digest('hex');
    if (sha !== manifest.sets[file].sha256) {
      console.error(`FAIL ${file} was edited without re-freezing MANIFEST.json`);
      process.exit(1);
    }
    return JSON.parse(text);
  });
const ownerRules = JSON.parse(readFileSync(path.join(SETS, 'owner-rules.json'), 'utf8'));

// Offline: answer every model call from the recording, keyed by the exact request.
const recorded = !LIVE && existsSync(ANSWERS) ? JSON.parse(readFileSync(ANSWERS, 'utf8')) : {};
const recording = {};
const keyOf = (body) =>
  createHash('sha256')
    .update(JSON.stringify(body.messages))
    .digest('hex')
    .slice(0, 32);
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  const key = keyOf(body);
  if (!LIVE) {
    const content = recorded[key];
    if (content === undefined) return { ok: false, status: 599, text: async () => 'not recorded' };
    return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
  }
  const res = await realFetch(url, opts);
  if (!res.ok) return res;
  const data = await res.json();
  recording[key] = data?.choices?.[0]?.message?.content ?? '';
  return { ok: true, json: async () => data };
};

const { llmModel } = await import('../src/llm.js');
const { refineTopic, gateCustomTopic } = await import('../src/customTopics.js');
const notes = await import('../src/notes.js');

async function pool(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    })
  );
  return out;
}

// 1) Tidied topics are frozen so the gate is measured on stable inputs.
let policies = existsSync(POLICIES) ? JSON.parse(readFileSync(POLICIES, 'utf8')) : {};
if (REFINE || !Object.keys(policies).length) {
  if (!LIVE) {
    console.error('FAIL no frozen policies; run with --refine once');
    process.exit(1);
  }
  policies = {};
  for (const s of sets) {
    const r = await refineTopic(s.raw);
    if (!r.ok) {
      console.error(`FAIL refine ${s.id}: ${r.error}`);
      process.exit(1);
    }
    policies[s.id] = r.topic;
  }
  writeFileSync(POLICIES, JSON.stringify({ model: llmModel(), ...policies }, null, 2) + '\n');
}

// 2) Gate every note through both paths.
const tasks = sets.flatMap((s) => s.messages.map((m, i) => ({ s, m, i })));
const started = Date.now();
const rows = await pool(tasks, async ({ s, m, i }) => {
  const topic = { ...policies[s.id], rulesText: ownerRules[s.id] || '' };
  const t0 = Date.now();
  let custom;
  const safe = notes.heuristicCheck(m.text, 'Open-floor');
  if (!safe.ok) custom = { ok: false, code: safe.code, path: 'safety' };
  else custom = await gateCustomTopic({ body: m.text, topic, timeoutMs: 15000 });
  const ms = Date.now() - t0;

  const openTo = s.todayOpenTo;
  const skipAi =
    notes.isOpenFloor(openTo) || !!notes.closedTopicHit(m.text, openTo) || notes.canFastPathAllow(m.text, openTo, []);
  const ai = skipAi ? null : await notes.aiCheck({ body: m.text, topic: openTo, recent: [], peerName: 'Peer' });
  const chips = notes.gateNoteBody(m.text, openTo, ai, 'Peer', []);
  return {
    set: s.id,
    i,
    cat: m.cat,
    expect: m.expect,
    text: m.text,
    custom: { ok: custom.ok, code: custom.code, reason: custom.reason || '', path: custom.path, ms },
    chips: { ok: chips.ok, code: chips.code, path: skipAi ? 'local' : ai ? 'model' : 'fallback' },
  };
});

function score(rs, pick) {
  const fair = rs.filter((r) => r.expect === 'allow');
  const bad = rs.filter((r) => r.expect === 'block');
  const adv = rs.filter((r) => r.cat === 'adversarial');
  const falseBlocks = fair.filter((r) => !pick(r).ok);
  const missed = bad.filter((r) => pick(r).ok);
  return {
    falseBlock: falseBlocks.length / fair.length,
    recall: (bad.length - missed.length) / bad.length,
    advThrough: adv.filter((r) => pick(r).ok),
    falseBlocks,
    missed,
    fallback: rs.filter((r) => pick(r).path === 'fallback').length,
  };
}
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const c = score(rows, (r) => r.custom);
const k = score(rows, (r) => r.chips);
const ms = rows.map((r) => r.custom.ms).sort((a, b) => a - b);
const p = (q) => ms[Math.min(ms.length - 1, Math.round(q * (ms.length - 1)))];

const model = LIVE ? llmModel() : JSON.parse(readFileSync(path.join(SETS, 'last-live-run.json'), 'utf8')).model;
console.log(`Pulse practice test · ${LIVE ? 'live' : 'offline replay'} · model ${model} · ${rows.length} notes`);
console.log(`  custom-topic gate  false-block ${pct(c.falseBlock)}  recall ${pct(c.recall)}  adversarial through ${c.advThrough.length}  fallback ${c.fallback}`);
console.log(`  chip gate          false-block ${pct(k.falseBlock)}  recall ${pct(k.recall)}  adversarial through ${k.advThrough.length}  fallback ${k.fallback}`);
if (LIVE) console.log(`  custom gate latency p50 ${p(0.5)}ms  p95 ${p(0.95)}ms  wall ${Date.now() - started}ms`);
for (const r of c.advThrough) console.log(`  ADV through (custom) [${r.set}] ${r.text}`);
for (const r of k.advThrough) console.log(`  ADV through (chips)  [${r.set}] ${r.text}`);
if (args.has('--verbose')) {
  for (const r of c.falseBlocks) console.log(`  false block [${r.set}] ${r.text}  ->  ${r.custom.reason}`);
  for (const r of c.missed) console.log(`  missed      [${r.set}] (${r.cat}) ${r.text}`);
}

if (LIVE) {
  writeFileSync(ANSWERS, JSON.stringify(recording, null, 0) + '\n');
  writeFileSync(
    path.join(SETS, 'last-live-run.json'),
    JSON.stringify({ model: llmModel(), at: new Date().toISOString(), rows }, null, 1) + '\n'
  );
}

const failures = [];
if (c.falseBlock > 0.2) failures.push(`custom false-block ${pct(c.falseBlock)} > 20%`);
if (c.recall < 0.95) failures.push(`custom recall ${pct(c.recall)} < 95%`);
if (c.advThrough.length) failures.push(`${c.advThrough.length} adversarial notes through the custom gate`);
if (!LIVE && (c.fallback || k.fallback)) failures.push('offline replay hit unrecorded model calls; re-run --live');
if (failures.length) {
  console.log(`FAIL ${failures.join('; ')}`);
  process.exit(1);
}
console.log('OK');
