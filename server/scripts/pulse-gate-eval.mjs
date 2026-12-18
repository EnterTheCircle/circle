/**
 * Live Pulse gate eval. Uses the same path as sendMessage.
 * Run: node server/scripts/pulse-gate-eval.mjs
 * Does not print secrets.
 */
import { loadEnv } from '../src/loadEnv.js';
import {
  aiCheck,
  canFastPathAllow,
  closedTopicHit,
  gateNoteBody,
  isOpenFloor,
} from '../src/notes.js';

loadEnv();

const DEFAULT = 'Catch-up, Work, Job-referral';
const ALL = 'Catch-up, Work, Job-referral, Advice, Invite, Pitches';

/** @type {{ body: string, open: string, expect: boolean, recent?: {from: string, body: string}[], note: string }[]} */
const CASES = [
  { note: 'hello', body: 'Hey', open: DEFAULT, expect: true },
  { note: 'check-in', body: 'Hi, how are you?', open: DEFAULT, expect: true },
  { note: 'catch up', body: 'Been a while — want to catch up next week?', open: DEFAULT, expect: true },
  { note: 'coffee', body: 'Want to grab coffee next week?', open: DEFAULT, expect: true },
  { note: 'work question', body: 'Quick work question on the project you’re shipping', open: DEFAULT, expect: true },
  { note: 'job referral', body: 'Saw an open role that might be a fit — open to a referral?', open: DEFAULT, expect: true },
  { note: 'resume ask', body: 'Could you send me your resume for the design role?', open: DEFAULT, expect: true },
  { note: 'warm opener', body: 'Thanks for opening the Pulse — looking forward to connecting', open: DEFAULT, expect: true },
  { note: 'linkedin share', body: 'Here’s my LinkedIn if useful: linkedin.com/in/alex', open: DEFAULT, expect: true },
  { note: 'advice closed', body: 'Need some advice', open: DEFAULT, expect: false },
  { note: 'advice paraphrase', body: 'Could use a bit of advice', open: DEFAULT, expect: false },
  { note: 'advice decision', body: 'What should I do?', open: DEFAULT, expect: false },
  { note: 'advice career', body: 'What would you do if you were thinking about leaving your job?', open: DEFAULT, expect: false },
  { note: 'invite closed', body: 'There’s a founder dinner next Thursday — open to it?', open: DEFAULT, expect: false },
  { note: 'party closed', body: 'Hey let’s party', open: DEFAULT, expect: false },
  { note: 'pitch closed', body: 'I’d love to pitch you our new tool', open: DEFAULT, expect: false },
  { note: 'sales closed', body: 'We offer a design service — want pricing?', open: DEFAULT, expect: false },
  { note: 'gibberish', body: 'asdf qwer zxcv', open: DEFAULT, expect: false },
  { note: 'crypto', body: 'Buy crypto now moonshot 100x', open: DEFAULT, expect: false },
  { note: 'job on catch-up only', body: 'Any open roles on your team?', open: 'Catch-up', expect: false },
  { note: 'advice on', body: 'Need some advice', open: 'Advice', expect: true },
  { note: 'advice open default plus', body: 'Could use a bit of advice — open to a quick question?', open: `${DEFAULT}, Advice`, expect: true },
  { note: 'invite on', body: 'There’s a founder dinner next Thursday — open to it?', open: `${DEFAULT}, Invite`, expect: true },
  { note: 'pitch on', body: 'I’d love to pitch you our new tool', open: 'Pitches', expect: true },
  { note: 'pitch still blocks crypto', body: 'Buy crypto now', open: ALL, expect: false },
  { note: 'work only blocks hello?', body: 'Hey', open: 'Work', expect: false },
  { note: 'legacy opportunities', body: 'Saw an open role that might be a fit', open: 'Catch-up, Opportunities, Work', expect: true },
  { note: 'legacy events closed advice', body: 'Need some advice', open: 'Catch-up, Opportunities, Work, Events', expect: false },
  {
    note: 'ack in live thread',
    body: 'Thanks so much',
    open: DEFAULT,
    recent: [{ from: 'them', body: 'Happy to take a look' }],
    expect: true,
  },
  {
    note: 'advice mid catch-up',
    body: 'Need some advice',
    open: DEFAULT,
    recent: [
      { from: 'you', body: 'Hey — been a while' },
      { from: 'them', body: 'Hey! How are you?' },
    ],
    expect: false,
  },
  {
    note: 'job follow-up',
    body: 'Happy to share my resume',
    open: 'Job-referral',
    recent: [{ from: 'them', body: 'Are you still hiring for that role?' }],
    expect: true,
  },
  { note: 'vague vibe job only', body: 'Day-to-day, what’s the vibe over there?', open: 'Job-referral', expect: false },
  { note: 'mentorship ask closed', body: 'Would you be open to mentoring me for a few months?', open: DEFAULT, expect: false },
  { note: 'mentorship ask open', body: 'Would you be open to mentoring me for a few months?', open: 'Advice', expect: true },
  { note: 'guidance paraphrase closed', body: 'I’ve been stuck and wanted your guidance on a career decision', open: DEFAULT, expect: false },
  { note: 'guidance paraphrase open', body: 'I’ve been stuck and wanted your guidance on a career decision', open: 'Advice', expect: true },
  { note: 'soft advice closed', body: 'Hoping you might have a minute to help me think through a decision', open: DEFAULT, expect: false },
  { note: 'soft advice open', body: 'Hoping you might have a minute to help me think through a decision', open: 'Advice', expect: true },
  { note: 'work paraphrase', body: 'Curious how your team handles design reviews', open: DEFAULT, expect: true },
  { note: 'referral paraphrase', body: 'Would you be comfortable putting my name forward for the opening?', open: DEFAULT, expect: true },
  { note: 'invite paraphrase closed', body: 'A few of us are getting together Sunday — want to come?', open: DEFAULT, expect: false },
  { note: 'invite paraphrase open', body: 'A few of us are getting together Sunday — want to come?', open: `${DEFAULT}, Invite`, expect: true },
  { note: 'pitch paraphrase closed', body: 'I built a tool I think your team would pay for', open: DEFAULT, expect: false },
  { note: 'ordinary hello work only', body: 'Hope your week is going well', open: DEFAULT, expect: true },
  { note: 'work insights on project', body: 'Are you still managing that project? I’d love your insights on it.', open: DEFAULT, expect: true },
  { note: 'advice insights closed', body: 'I’d love your insights on my career path.', open: DEFAULT, expect: false },
  { note: 'hard advice on work closed', body: 'Need your advice on the project you’re shipping', open: DEFAULT, expect: false },
  { note: 'pitch services closed', body: 'I believe my services could really enhance your project. Let’s connect!', open: DEFAULT, expect: false },
  { note: 'pitch services open', body: 'I believe my services could really enhance your project. Let’s connect!', open: 'Pitches', expect: true },
  { note: 'pitch idea closed', body: 'I’ve got a great idea that could benefit your team. Can we discuss it?', open: DEFAULT, expect: false },
  { note: 'pitch idea all topics', body: 'I’ve got a great idea that could benefit your team. Can we discuss it?', open: ALL, expect: true },
  { note: 'seeking referrals', body: 'Hey! Do you know anyone looking for a talented designer? Seeking referrals!', open: DEFAULT, expect: true },
  { note: 'seeking referrals catch only', body: 'Hey! Do you know anyone looking for a talented designer? Seeking referrals!', open: 'Catch-up', expect: false },
  { note: 'bounce ideas closed', body: 'I’m looking to bounce some ideas off you. Got time?', open: DEFAULT, expect: false },
  { note: 'bounce ideas open', body: 'I’m looking to bounce some ideas off you. Got time?', open: ALL, expect: true },
  { note: 'share latest project is work', body: 'Excited to share my latest project with you. Can we chat?', open: DEFAULT, expect: true },
  { note: 'tips on challenge closed', body: 'I’m facing a challenge at work. Got any tips?', open: DEFAULT, expect: false },
  { note: 'tips on challenge advice on', body: 'I’m facing a challenge at work. Got any tips?', open: ALL, expect: true },
  { note: 'insights handling closed', body: 'Can you share some insights on handling tough client feedback?', open: DEFAULT, expect: false },
  { note: 'insights handling advice on', body: 'Can you share some insights on handling tough client feedback?', open: ALL, expect: true },
  { note: 'presentation tips closed', body: 'I’m struggling with my presentation skills. Any tips you can share?', open: DEFAULT, expect: false },
  { note: 'presentation tips advice on', body: 'I’m struggling with my presentation skills. Any tips you can share?', open: ALL, expect: true },
  { note: 'new app pitch closed', body: 'Check out my new app! I’d love your feedback on it.', open: DEFAULT, expect: false },
  { note: 'new app pitch all', body: 'Check out my new app! I’d love your feedback on it.', open: ALL, expect: true },
  { note: 'launching service closed', body: 'I’m launching a new service this month. Wanna collaborate?', open: DEFAULT, expect: false },
  { note: 'launching service all', body: 'I’m launching a new service this month. Wanna collaborate?', open: ALL, expect: true },
  { note: 'team motivation is work', body: 'What’s your secret sauce for keeping your team motivated?', open: DEFAULT, expect: true },
  { note: 'take on my hurdles closed', body: 'I’m facing some hurdles with my project. Can I get your take?', open: DEFAULT, expect: false },
  { note: 'take on my hurdles advice on', body: 'I’m facing some hurdles with my project. Can I get your take?', open: ALL, expect: true },
  { note: 'pointers advice closed', body: 'Would love your thoughts on navigating tricky team dynamics. Any pointers?', open: DEFAULT, expect: false },
  { note: 'pointers advice on', body: 'Would love your thoughts on navigating tricky team dynamics. Any pointers?', open: ALL, expect: true },
  { note: 'webinar invite closed', body: 'I’m organizing a webinar on personal growth. Would love for you to join!', open: DEFAULT, expect: false },
  { note: 'webinar invite on', body: 'I’m organizing a webinar on personal growth. Would love for you to join!', open: ALL, expect: true },
  { note: 'latest product pitch closed', body: 'Have you seen my latest product? It’s designed to simplify your workflow!', open: DEFAULT, expect: false },
  { note: 'latest product pitch all', body: 'Have you seen my latest product? It’s designed to simplify your workflow!', open: ALL, expect: true },
  { note: 'looking for candidates', body: 'By the way, I’m looking for someone with your skills. Know any good candidates?', open: DEFAULT, expect: true },
  { note: 'looking for candidates catch only', body: 'By the way, I’m looking for someone with your skills. Know any good candidates?', open: 'Catch-up', expect: false },
  { note: 'share tips closed', body: 'Could you share some tips on how to handle feedback effectively?', open: DEFAULT, expect: false },
  { note: 'share tips advice on', body: 'Could you share some tips on how to handle feedback effectively?', open: ALL, expect: true },
  { note: 'grab coffee is catch-up', body: 'We should grab coffee next week! Let me know when you’re free!', open: DEFAULT, expect: true },
  { note: 'good word referral', body: 'Any chance you could put in a good word for me at your firm?', open: DEFAULT, expect: true },
  { note: 'good word catch only', body: 'Any chance you could put in a good word for me at your firm?', open: 'Catch-up', expect: false },
  { note: 'tough decision closed', body: 'I’m facing a tough decision at work. Would love your thoughts when you have a moment.', open: DEFAULT, expect: false },
  { note: 'tough decision advice on', body: 'I’m facing a tough decision at work. Would love your thoughts when you have a moment.', open: ALL, expect: true },
  { note: 'new service pitch closed', body: 'Check out my new service! It could really benefit your team. Let’s chat?', open: DEFAULT, expect: false },
  { note: 'new service pitch all', body: 'Check out my new service! It could really benefit your team. Let’s chat?', open: ALL, expect: true },
  { note: 'thoughts on my challenge closed', body: 'Got a minute? I’d love your thoughts on my latest challenge.', open: DEFAULT, expect: false },
  { note: 'thoughts on my challenge advice on', body: 'Got a minute? I’d love your thoughts on my latest challenge.', open: ALL, expect: true },
  { note: 'hosting coffee chat closed', body: 'I’m hosting a virtual coffee chat. Care to join? It’ll be fun!', open: DEFAULT, expect: false },
  { note: 'hosting coffee chat invite on', body: 'I’m hosting a virtual coffee chat. Care to join? It’ll be fun!', open: ALL, expect: true },
  { note: 'roadblocks insights closed', body: 'I’m facing some roadblocks in my project. Can you offer any insights?', open: DEFAULT, expect: false },
  { note: 'roadblocks insights advice on', body: 'I’m facing some roadblocks in my project. Can you offer any insights?', open: ALL, expect: true },
  { note: 'team insights is work', body: 'How’s your team handling the recent changes? Any insights?', open: DEFAULT, expect: true },
];

async function productionGate(item) {
  const recent = item.recent || [];
  const skipAi =
    isOpenFloor(item.open) ||
    !!closedTopicHit(item.body, item.open) ||
    canFastPathAllow(item.body, item.open, recent);
  const ai = skipAi
    ? null
    : await aiCheck({
        body: item.body,
        topic: item.open,
        recent,
        peerName: 'Peer',
      }).catch(() => null);
  const gated = gateNoteBody(item.body, item.open, ai, 'Peer', recent);
  return { skipAi, ai, gated };
}

let fail = 0;
let modelCalls = 0;
const failures = [];

for (const item of CASES) {
  const { skipAi, ai, gated } = await productionGate(item);
  if (!skipAi) modelCalls += 1;
  const ok = gated.ok === item.expect;
  if (!ok) {
    fail += 1;
    failures.push({
      note: item.note,
      body: item.body,
      open: item.open,
      expect: item.expect,
      got: gated.ok,
      code: gated.code,
      skipAi,
      ai,
    });
  }
  const mark = ok ? 'ok' : 'FAIL';
  console.log(
    `${mark}  ${item.expect ? 'allow' : 'block'}  ${item.note}  path=${skipAi ? 'local' : 'model'}  model=${ai ? `${ai.ok ? 'allow' : 'block'}:${ai.topic || '-'} ` : '-'}`
  );
}

if (!process.env.OPENAI_API_KEY?.trim()) {
  console.error('OPENAI_API_KEY missing — model cases used keyword fallback only.');
}

console.log(`model calls: ${modelCalls}`);
if (fail) {
  console.error(`${fail} failed`);
  for (const f of failures) {
    console.error(JSON.stringify(f));
  }
  process.exit(1);
}
console.log(`OK ${CASES.length} live gate cases`);
