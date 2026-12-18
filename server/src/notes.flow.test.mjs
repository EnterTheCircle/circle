/**
 * Realistic Pulse conversation flows.
 * Run: node server/src/notes.flow.test.mjs
 */
import { gateNoteBody } from './notes.js';

const open = 'Catch-up, Work, Job-referral';
const oppWork = 'Job-referral, Work';
const catchOnly = 'Catch-up';
const adviceOnly = 'Advice';
const events = 'Catch-up, Work, Job-referral, Invite';

/** @type {{ name: string, open: string, steps: { from: string, body: string, expect: boolean }[] }[]} */
const flows = [
  {
    name: 'FX sales intro (real bug)',
    open: oppWork,
    steps: [
      {
        from: 'asker',
        body: 'Hi Surya, thank you for taking my message. Just wanted to reach out to ask you about the open role on the fxsales team and if I could be a good fit',
        expect: true,
      },
      { from: 'surya', body: 'what is your background', expect: true },
      { from: 'asker', body: 'I spent 4 years in FX sales at a bulge bracket — happy to share more', expect: true },
      { from: 'surya', body: 'send me your resume', expect: true },
      { from: 'asker', body: 'Sure — mostly EURUSD flow and institutional coverage', expect: true },
      { from: 'surya', body: 'Sounds good, thanks', expect: true },
    ],
  },
  {
    name: 'Warm intro open + thanks',
    open,
    steps: [
      {
        from: 'asker',
        body: 'Thanks for opening the Pulse — looking forward to connecting',
        expect: true,
      },
      { from: 'host', body: 'Happy to connect. What are you working on?', expect: true },
      { from: 'asker', body: 'Building a small product for founders — would love your thoughts', expect: true },
      { from: 'host', body: 'Happy to take a look', expect: true },
    ],
  },
  {
    name: 'Catch-up only stays warm',
    open: catchOnly,
    steps: [
      { from: 'a', body: 'Hey', expect: true },
      { from: 'b', body: 'Hey! How are you?', expect: true },
      { from: 'a', body: 'Been a while — want to catch up next week?', expect: true },
      { from: 'b', body: 'Would love that', expect: true },
      { from: 'a', body: 'Saw an open role that might be a fit', expect: false },
      { from: 'a', body: 'Drinks tonight?', expect: false },
    ],
  },
  {
    name: 'Advice thread',
    open: adviceOnly,
    steps: [
      {
        from: 'a',
        body: 'Could use a bit of advice — open to a quick question?',
        expect: true,
      },
      { from: 'b', body: 'Of course — what’s on your mind?', expect: true },
      {
        from: 'a',
        body: 'Thinking about switching into product — any thoughts on the path?',
        expect: true,
      },
      { from: 'b', body: 'Tell me about your background first', expect: true },
      { from: 'a', body: 'Thanks so much', expect: true },
    ],
  },
  {
    name: 'Work collab',
    open: 'Work',
    steps: [
      { from: 'a', body: 'Quick work question on the project', expect: true },
      { from: 'b', body: 'Sure — what’s up?', expect: true },
      { from: 'a', body: 'Can we sync on the deadline tomorrow?', expect: true },
      { from: 'b', body: 'Works for me', expect: true },
      { from: 'a', body: 'Perfect, thanks!', expect: true },
      { from: 'a', body: 'Wanna go dancing tonight?', expect: false },
    ],
  },
  {
    name: 'Job referral hiring chat',
    open: 'Job-referral',
    steps: [
      { from: 'a', body: 'Saw an open role that might be a fit for you', expect: true },
      { from: 'b', body: 'Interesting — tell me more', expect: true },
      { from: 'a', body: 'It’s on the FX sales team in NYC', expect: true },
      { from: 'b', body: 'What’s the interview process like?', expect: true },
      { from: 'a', body: 'Happy to intro you to the hiring manager', expect: true },
      { from: 'b', body: 'Appreciate it!', expect: true },
    ],
  },
  {
    name: 'Events allowed when open',
    open: events,
    steps: [
      { from: 'a', body: 'There’s a founder dinner next Thursday — open to it?', expect: true },
      { from: 'b', body: 'Sounds fun — count me in', expect: true },
      { from: 'a', body: 'Great, I’ll send the invite', expect: true },
    ],
  },
  {
    name: 'Still block junk / spam shape',
    open,
    steps: [
      { from: 'a', body: 'asdf qwer zxcv', expect: false },
      { from: 'a', body: 'Buy crypto now moonshot 100x', expect: false },
      { from: 'a', body: 'Hey let’s party', expect: false },
      { from: 'a', body: 'What the fuck', expect: false },
    ],
  },
  {
    name: 'Acknowledgments keep a live thread going',
    open: oppWork,
    steps: [
      {
        from: 'a',
        body: 'Wanted to ask about the open role on your team',
        expect: true,
      },
      { from: 'b', body: 'Sure', expect: true },
      { from: 'a', body: 'Thanks!', expect: true },
      { from: 'b', body: 'Of course', expect: true },
      { from: 'a', body: 'Got it', expect: true },
      { from: 'b', body: 'Makes sense', expect: true },
      { from: 'a', body: 'Thanks Surya!', expect: true },
    ],
  },
  {
    name: 'Post Open-Pulse thank you',
    open,
    steps: [
      {
        from: 'a',
        body: 'Thanks for opening the Pulse — looking forward to connecting',
        expect: true,
      },
      { from: 'b', body: 'Glad to connect', expect: true },
      { from: 'a', body: 'Here’s my LinkedIn if useful linkedin.com/in/alex', expect: true },
    ],
  },
  {
    name: 'Interview follow-ups on Job referral',
    open: 'Job-referral',
    steps: [
      { from: 'a', body: 'Are you still hiring for that role?', expect: true },
      { from: 'b', body: 'Yes — what’s your background?', expect: true },
      {
        from: 'a',
        body: 'Happy to share my resume or jump on a quick call',
        expect: true,
      },
      { from: 'b', body: 'Send it over when you can', expect: true },
    ],
  },
  {
    name: 'Catch-up must not become recruiting',
    open: catchOnly,
    steps: [
      { from: 'a', body: 'Hey — been meaning to reconnect', expect: true },
      { from: 'b', body: 'Would love that', expect: true },
      { from: 'a', body: 'Any open roles on your team?', expect: false },
      { from: 'a', body: 'Can I send my resume?', expect: false },
    ],
  },
  {
    name: 'Advice stays closed on the default topics',
    open,
    steps: [
      { from: 'a', body: 'Hey — been a while', expect: true },
      { from: 'b', body: 'Hey! How are you?', expect: true },
      { from: 'a', body: 'Need some advice', expect: false },
      { from: 'a', body: 'Could use a bit of advice', expect: false },
      { from: 'a', body: 'What should I do?', expect: false },
    ],
  },
  {
    name: 'Pitch stays closed until Pitches is on',
    open,
    steps: [
      { from: 'a', body: 'I’d love to pitch you our new tool', expect: false },
    ],
  },
];

let fail = 0;
let pass = 0;

for (const flow of flows) {
  /** @type {{ from: string, body: string }[]} */
  const recent = [];
  for (const step of flow.steps) {
    const r = gateNoteBody(step.body, flow.open, null, 'Peer', recent);
    if (r.ok !== step.expect) {
      fail += 1;
      console.error(
        `FAIL [${flow.name}]`,
        JSON.stringify(step.body),
        `expect=${step.expect} got=${r.ok}`,
        r.code || '',
        r.error || ''
      );
    } else {
      pass += 1;
    }
    if (r.ok) recent.push({ from: step.from, body: step.body });
    // Keep last 4 like sendMessage
    if (recent.length > 4) recent.shift();
  }
}

if (fail) {
  console.error(`${fail} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`OK ${pass} flow steps across ${flows.length} conversations`);
