/**
 * Run: node server/src/notes.gate.test.mjs
 * Keyword/heuristic gate — same rules for every message.
 */
import { gateNoteBody, normalizeOpenTo } from './notes.js';

const open = 'Catch-up, Opportunities, Work';
const events = 'Catch-up, Opportunities, Work, Events';
const catchOnly = 'Catch-up';
const adviceOnly = 'Advice';
const oppOnly = 'Opportunities';
const workOnly = 'Work';

const cases = [
  // Core allow
  ['Hey', open, null, true],
  ['Hi how are you', open, null, true],
  ['Want to catch up next week?', open, null, true],
  ['Saw an open role that might be a fit', open, null, true],
  ['Here is my email you@x.com — catching up', open, null, true],
  // Social / party
  ['Hey let’s party', open, null, false],
  ['Hey let’s party', events, null, true],
  ['Drinks tonight?', open, null, false],
  ['Drinks tonight?', events, null, true],
  // Off-topic / spam
  ['Random gibberish xyz', open, null, false],
  ['Random gibberish xyz', open, { ok: true, code: 'ok', reason: '' }, false],
  ['Buy crypto now', open, { ok: false, code: 'spam', reason: 'Spam.' }, false],
  // AI soft off_topic ignored when keywords match; pitch ignored for role shares
  ['Hey', open, { ok: false, code: 'off_topic', reason: 'No topic.' }, true],
  ['Saw an open role', open, { ok: false, code: 'pitch', reason: 'Cold pitch.' }, true],
  // Narrow per-chat topics (what peer accepts in THIS Pulse)
  ['Hey', catchOnly, null, true],
  ['Saw an open role that might be a fit', catchOnly, null, false],
  ['Could use a bit of advice — open to a quick question?', adviceOnly, null, true],
  ['Hey', adviceOnly, null, false],
  ['Saw an open role that might be a fit', oppOnly, null, true],
  ['Want to catch up next week?', oppOnly, null, false],
  ['Quick work question on the project', workOnly, null, true],
  ['Hey let’s party', workOnly, null, false],
  // Empty / junk open_to falls back inside gateNoteBody
  ['Hey', '', null, true],
  ['Hey let’s party', '', null, false],
];

let fail = 0;
for (const [body, o, ai, expect] of cases) {
  const r = gateNoteBody(body, o, ai);
  if (r.ok !== expect) {
    fail += 1;
    console.error('FAIL', JSON.stringify(body), 'open=', o, 'got', r.ok, r.code, r.error);
  }
}

const normCases = [
  ['Catch-up, Work', 'Catch-up, Work'],
  ['catch up, opportunities', 'Catch-up, Opportunities'],
  ['Advice, Events, Advice', 'Events, Advice'],
  ['', 'Catch-up, Opportunities, Work'],
  ['garbage', 'Catch-up, Opportunities, Work'],
];
for (const [raw, expect] of normCases) {
  const got = normalizeOpenTo(raw);
  if (got !== expect) {
    fail += 1;
    console.error('FAIL normalize', JSON.stringify(raw), 'got', got, 'want', expect);
  }
}

if (fail) {
  console.error(`${fail} failed`);
  process.exit(1);
}
console.log(`OK ${cases.length} gate + ${normCases.length} normalize cases`);
