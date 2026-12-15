/**
 * Run: node server/src/notes.gate.test.mjs
 * AI-first topic gate + keyword fast-path / fallback.
 */
import {
  canFastPathAllow,
  gateNoteBody,
  isOpenFloor,
  keywordTopicOk,
  normalizeOpenTo,
} from './notes.js';

const open = 'Catch-up, Opportunities, Work';
const events = 'Catch-up, Opportunities, Work, Events';
const catchOnly = 'Catch-up';
const adviceOnly = 'Advice';
const oppOnly = 'Opportunities';
const workOnly = 'Work';
const floor = 'Open-floor, Catch-up, Opportunities, Work';
const floorOnly = 'Open-floor';

const cases = [
  // Keyword fallback (no AI)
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
  // Off-topic without AI
  ['Random gibberish xyz', open, null, false],
  // AI-first: model may allow conversational notes keywords miss
  ['Random gibberish xyz', open, { ok: true, code: 'ok', reason: '' }, true],
  ['Day-to-day, what’s the vibe over there?', oppOnly, { ok: true, code: 'ok', reason: '' }, true],
  ['Day-to-day, what’s the vibe over there?', oppOnly, null, false],
  // Spam / pitch still hard-block
  ['Buy crypto now', open, { ok: false, code: 'spam', reason: 'Spam.' }, false],
  // Soft AI off_topic ignored when keywords match
  ['Hey', open, { ok: false, code: 'off_topic', reason: 'No topic.' }, true],
  // Pitch ignored for resume / role on pro topics
  ['Saw an open role', open, { ok: false, code: 'pitch', reason: 'Cold pitch.' }, true],
  ['send me your resume', open, { ok: false, code: 'pitch', reason: 'Pitch.' }, true],
  // Narrow per-chat topics
  ['Hey', catchOnly, null, true],
  ['Saw an open role that might be a fit', catchOnly, null, false],
  ['Could use a bit of advice — open to a quick question?', adviceOnly, null, true],
  ['Hey', adviceOnly, null, false],
  ['Saw an open role that might be a fit', oppOnly, null, true],
  ['what is your background', oppOnly, null, true],
  ['What is your background?', open, null, true],
  ['Thanks for opening the Pulse — looking forward to connecting', open, null, true],
  ['Happy to share my resume', oppOnly, null, true],
  ['send me your resume', oppOnly, null, true],
  ['Want to catch up next week?', oppOnly, null, false],
  ['Quick work question on the project', workOnly, null, true],
  ['Tell me about your experience', workOnly, null, true],
  ['Hey let’s party', workOnly, null, false],
  ['Would love that', catchOnly, null, true],
  ['Any open roles on your team?', catchOnly, null, false],
  // Empty / junk open_to falls back inside gateNoteBody
  ['Hey', '', null, true],
  ['Hey let’s party', '', null, false],
  // Open floor — no topic gate
  ['Hey let’s party', floor, null, true],
  ['Random gibberish xyz', floor, null, true],
  ['Buy crypto now', floor, { ok: false, code: 'spam', reason: 'Spam.' }, true],
  ['Anything at all', floorOnly, null, true],
  ['', floor, null, false],
  // Safety always — even with Open floor
  ['What the fuck', floor, null, false],
  ['See data:image/png;base64,aaaa', open, null, false],
  ['Here’s my file report.pdf', open, null, false],
  ['Hey shit happens', open, null, false],
];

let fail = 0;
for (const [body, o, ai, expect] of cases) {
  const r = gateNoteBody(body, o, ai);
  if (r.ok !== expect) {
    fail += 1;
    console.error('FAIL', JSON.stringify(body), 'open=', o, 'got', r.ok, r.code, r.error);
  }
}

const floorCases = [
  ['Open-floor, Work', true],
  ['open floor', true],
  ['Catch-up, Work', false],
  ['', false],
];
for (const [raw, expect] of floorCases) {
  if (isOpenFloor(raw) !== expect) {
    fail += 1;
    console.error('FAIL isOpenFloor', JSON.stringify(raw), 'got', isOpenFloor(raw));
  }
}

const normCases = [
  ['Catch-up, Work', 'Catch-up, Work'],
  ['catch up, opportunities', 'Catch-up, Opportunities'],
  ['Advice, Events, Advice', 'Events, Advice'],
  ['', 'Catch-up, Opportunities, Work'],
  ['garbage', 'Catch-up, Opportunities, Work'],
  ['Open-floor, Events', 'Open-floor, Events'],
  ['open floor, catch-up', 'Open-floor, Catch-up'],
  ['Open-floor', 'Open-floor, Catch-up, Opportunities, Work'],
];
for (const [raw, expect] of normCases) {
  const got = normalizeOpenTo(raw);
  if (got !== expect) {
    fail += 1;
    console.error('FAIL normalize', JSON.stringify(raw), 'got', got, 'want', expect);
  }
}

const fastCases = [
  ['Hey', open, true],
  ['send me your resume', open, true],
  ['Day-to-day, what’s the vibe over there?', oppOnly, false],
  ['Buy crypto job airdrop now', open, false], // keyword may hit "job" but force AI
  ['Random xyz', open, false],
];
for (const [body, o, expect] of fastCases) {
  const got = canFastPathAllow(body, o, []);
  if (got !== expect) {
    fail += 1;
    console.error(
      'FAIL fastPath',
      JSON.stringify(body),
      'got',
      got,
      'want',
      expect,
      'kw',
      keywordTopicOk(body, o)
    );
  }
}

if (fail) {
  console.error(`${fail} failed`);
  process.exit(1);
}
console.log(
  `OK ${cases.length} gate + ${floorCases.length} open-floor + ${normCases.length} normalize + ${fastCases.length} fast-path cases`
);
