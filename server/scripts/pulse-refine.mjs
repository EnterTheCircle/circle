/**
 * Pulse refine agent loop.
 * Runs the keyword tests, then the live model eval, and prints what still fails.
 * Run: node server/scripts/pulse-refine.mjs
 *
 * This script does not edit code. A coding agent reads the failures,
 * tightens the gate, and runs this again until the cases pass.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function run(label, args) {
  console.log(`\n== ${label} ==`);
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  return result.status === 0;
}

const steps = [
  ['gate tests', ['server/src/notes.gate.test.mjs']],
  ['flow tests', ['server/src/notes.flow.test.mjs']],
  ['live model eval', ['server/scripts/pulse-gate-eval.mjs']],
  ['adversarial eval', ['server/scripts/pulse-adversarial.mjs']],
];

let failed = 0;
for (const [label, args] of steps) {
  if (!run(label, args)) failed += 1;
}

if (failed) {
  console.error(`\nPulse refine: ${failed} step(s) failed. Fix wrong allows and wrong blocks, then run again.`);
  process.exit(1);
}
console.log('\nPulse refine: all checks passed.');
