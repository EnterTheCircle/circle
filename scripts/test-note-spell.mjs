/**
 * Quick regression for note spelling assist.
 * Run: node scripts/test-note-spell.mjs
 */
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modUrl = pathToFileURL(path.join(__dirname, '../lib/noteSpellAssist.ts')).href;
const { suggestNoteSpelling } = await import(modUrl);

function expect(name, input, want) {
  const got = suggestNoteSpelling(input);
  const corrected = got?.corrected ?? null;
  const ok = corrected === want;
  if (!ok) {
    console.error(`FAIL ${name}: ${JSON.stringify(input)} => ${JSON.stringify(corrected)} (want ${JSON.stringify(want)})`);
    process.exitCode = 1;
  } else {
    console.log(`ok   ${name}`);
  }
}

expect('lone H', 'H', 'Hi');
expect('lone h', 'h', 'Hi');
expect('H bang', 'H!', 'Hi!');
expect('clean Hi', 'Hi', null);
expect('clean sentence', 'Hey — just catching up.', null);
expect('pronoun I', 'I think so', null);
expect('article A', 'A friend of mine', null);
expect('teh', 'teh meeting', 'the meeting');
expect('helo', 'helo there', 'Hello there');
expect('oppurtunity', 'oppurtunity for you', 'opportunity for you');
expect('catchup', 'catchup soon', 'catch up soon');
expect('no slang pls', 'pls help', null);
expect('empty', '   ', null);

if (!process.exitCode) console.log('\nAll spelling assist checks passed.');
