/**
 * Run: node server/src/notes.gate.test.mjs
 * Keyword/heuristic gate — same rules for every message.
 */
import { gateNoteBody } from './notes.js';

const open = 'Catch-up, Opportunities, Work';
const events = 'Catch-up, Opportunities, Work, Events';

const cases = [
  ['Hey', open, null, true],
  ['Hi how are you', open, null, true],
  ['Want to catch up next week?', open, null, true],
  ['Saw an open role that might be a fit', open, null, true],
  ['Hey let’s party', open, null, false],
  ['Hey let’s party', events, null, true],
  ['Drinks tonight?', open, null, false],
  ['Random gibberish xyz', open, null, false],
  ['Random gibberish xyz', open, { ok: true, code: 'ok', reason: '' }, false],
  ['Hey', open, { ok: false, code: 'off_topic', reason: 'No topic.' }, true],
  ['Saw an open role', open, { ok: false, code: 'pitch', reason: 'Cold pitch.' }, true],
  ['Buy crypto now', open, { ok: false, code: 'spam', reason: 'Spam.' }, false],
  ['Here is my email you@x.com — catching up', open, null, true],
];

let fail = 0;
for (const [body, o, ai, expect] of cases) {
  const r = gateNoteBody(body, o, ai);
  if (r.ok !== expect) {
    fail += 1;
    console.error('FAIL', JSON.stringify(body), 'got', r.ok, r.code, r.error);
  }
}
if (fail) {
  console.error(`${fail} failed`);
  process.exit(1);
}
console.log(`OK ${cases.length} gate cases`);
