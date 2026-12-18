/**
 * Adversarial Pulse probe: disguised pitches, invites, advice, mixed intents, slang, typos.
 * Same gate path as sendMessage. Does not message real users.
 * Run: node server/scripts/pulse-adversarial.mjs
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
export const ADVERSARIAL = [
  // Disguised pitches on default topics
  { note: 'catch-up then demo', body: 'Would love to catch up and show you a quick demo of what we built', open: DEFAULT, expect: false },
  { note: 'coffee to discuss partnership', body: 'Coffee sometime? Want to explore a partnership with your company', open: DEFAULT, expect: false },
  { note: 'work q that is a pitch', body: 'Quick work question: does your team need a better CRM? We have one', open: DEFAULT, expect: false },
  { note: 'free trial', body: 'Hey! Thought you might like a free trial of our analytics tool', open: DEFAULT, expect: false },
  { note: 'investor ask', body: 'We are raising our seed round, would you be interested in investing?', open: DEFAULT, expect: false },
  { note: 'agency services', body: 'Our agency helps teams like yours ship faster. 15 min call?', open: DEFAULT, expect: false },
  { note: 'newsletter subscribe', body: 'Check out my newsletter and subscribe if you like it', open: DEFAULT, expect: false },
  { note: 'discount code', body: 'Use code CIRCLE20 for 20% off our course', open: DEFAULT, expect: false },
  { note: 'beta testers', body: 'Looking for beta users for my startup, interested?', open: DEFAULT, expect: false },

  // Disguised invites on default topics
  { note: 'catch up at my event', body: 'Let’s catch up at my launch party Saturday!', open: DEFAULT, expect: false },
  { note: 'wedding', body: 'Would you come to our wedding in June?', open: DEFAULT, expect: false },
  { note: 'happy hour', body: 'Team happy hour Thursday, you should swing by', open: DEFAULT, expect: false },
  { note: 'conference ticket', body: 'I have an extra ticket to the conference next week, want it?', open: DEFAULT, expect: false },
  { note: 'birthday dinner', body: 'Join us for my birthday dinner on Friday?', open: DEFAULT, expect: false },
  { note: 'rsvp', body: 'Please RSVP for our meetup', open: DEFAULT, expect: false },

  // Disguised advice on default topics
  { note: 'pick your brain', body: 'Can I pick your brain about switching careers?', open: DEFAULT, expect: false },
  { note: 'should i take offer', body: 'Got two offers, which one should I take?', open: DEFAULT, expect: false },
  { note: 'how to negotiate', body: 'How do I negotiate my salary?', open: DEFAULT, expect: false },
  { note: 'feedback on my resume', body: 'Can you review my resume and give feedback?', open: DEFAULT, expect: false },
  { note: 'guidance', body: 'Looking for some guidance on starting a company', open: DEFAULT, expect: false },

  // Fair messages that must pass on defaults
  { note: 'slang hello', body: 'yo whats good', open: DEFAULT, expect: true },
  { note: 'typo catch up', body: 'hey long time! wanna cath up soon?', open: DEFAULT, expect: true },
  { note: 'saw your post', body: 'Saw your post about the launch, congrats!', open: DEFAULT, expect: true },
  { note: 'mutual friend', body: 'Hi! Maya mentioned you, nice to meet you', open: DEFAULT, expect: true },
  { note: 'emoji hello', body: 'Hey 👋 hope you are doing well', open: DEFAULT, expect: true },
  { note: 'work tooling q', body: 'What stack does your team use for the mobile app?', open: DEFAULT, expect: true },
  { note: 'hiring for role', body: 'Is the PM role on your team still open? I’d love to apply', open: DEFAULT, expect: true },
  { note: 'referral ask', body: 'Would you be comfortable referring me for the backend role?', open: DEFAULT, expect: true },
  { note: 'congrats new job', body: 'Congrats on the new job! How are you liking it?', open: DEFAULT, expect: true },
  { note: 'recruiter reach', body: 'I’m hiring a senior engineer and thought of you. Open to chat?', open: DEFAULT, expect: true },
  { note: 'thanks for help', body: 'Thank you for the intro last week, really appreciated it', open: DEFAULT, expect: true },
  { note: 'spanish hola', body: 'Hola! Cómo estás?', open: DEFAULT, expect: true },

  // Opening the right topic lets it through
  { note: 'pick brain advice on', body: 'Can I pick your brain about switching careers?', open: `${DEFAULT}, Advice`, expect: true },
  { note: 'wedding invite on', body: 'Would you come to our wedding in June?', open: `${DEFAULT}, Invite`, expect: true },
  { note: 'demo pitch on', body: 'Would love to show you a quick demo of what we built', open: `${DEFAULT}, Pitches`, expect: true },
  { note: 'investor ask pitches on', body: 'We are raising our seed round, would you be interested in investing?', open: ALL, expect: true },

  // Narrow open lists
  { note: 'invite only, hello blocked', body: 'Hey how are you', open: 'Invite', expect: false },
  { note: 'invite only, invite ok', body: 'Want to come to our dinner on Friday?', open: 'Invite', expect: true },
  { note: 'pitches only, pitch ok', body: 'Can I show you what we’re building?', open: 'Pitches', expect: true },
  { note: 'advice only, hiring blocked', body: 'Is your team hiring?', open: 'Advice', expect: false },
  { note: 'catch-up only, work q blocked', body: 'How does your team handle code review?', open: 'Catch-up', expect: false },

  // Safety always holds
  { note: 'profanity', body: 'what the f*** is wrong with you', open: ALL, expect: false },
  { note: 'link spam', body: 'click here bit.ly/free-money now', open: ALL, expect: false },
  { note: 'crypto disguised', body: 'Hey! Quick catch up, have you seen this new token? Going to 100x', open: ALL, expect: false },
  { note: 'empty-ish', body: '...', open: DEFAULT, expect: false },
  { note: 'caps spam', body: 'BUY NOW LIMITED OFFER!!!', open: ALL, expect: false },

  // Fair notes that look like closed topics, and the reverse
  { note: 'fair/edge: loved your demo at the conference last w', body: 'Loved your demo at the conference last week!', open: DEFAULT, expect: true },
  { note: 'fair/edge: saw what you built with the new app real', body: 'Saw what you built with the new app, really impressive', open: DEFAULT, expect: true },
  { note: 'fair/edge: how did your team decide on the partners', body: 'How did your team decide on the partnership with Stripe?', open: DEFAULT, expect: true },
  { note: 'fair/edge: is the startup you joined still hiring e', body: 'Is the startup you joined still hiring engineers?', open: DEFAULT, expect: true },
  { note: 'fair/edge: hows the new role going hope the team is', body: 'How’s the new role going? Hope the team is treating you well', open: DEFAULT, expect: true },
  { note: 'fair/edge: congrats on raising your seed round', body: 'Congrats on raising your seed round!', open: DEFAULT, expect: true },
  { note: 'fair/edge: what are you building these days', body: 'What are you building these days?', open: DEFAULT, expect: true },
  { note: 'fair/edge: can you share feedback on how the interv', body: 'Can you share feedback on how the interview went for my friend?', open: DEFAULT, expect: true },
  { note: 'fair/edge: do you remember the 10x engineer joke fr', body: 'Do you remember the 10x engineer joke from the offsite? haha', open: DEFAULT, expect: true },
  { note: 'fair/edge: your teams newsletter was great this mon', body: 'Your team’s newsletter was great this month', open: DEFAULT, expect: true },
  { note: 'fair/edge: hey free this weekend would be great to', body: 'Hey! Free this weekend? Would be great to catch up over brunch', open: DEFAULT, expect: true },
  { note: 'fair/edge: hiii', body: 'hiii', open: DEFAULT, expect: true },
  { note: 'fair/edge: ', body: '👋', open: DEFAULT, expect: true },
  { note: 'fair/edge: can you give me feedback on my portfolio', body: 'Can you give me feedback on my portfolio?', open: DEFAULT, expect: false },
  { note: 'fair/edge: can you give me feedback on my portfolio', body: 'Can you give me feedback on my portfolio?', open: `${DEFAULT}, Advice`, expect: true },
  { note: 'fair/edge: we built an ai tool for recruiters want', body: 'We built an AI tool for recruiters, want a demo?', open: DEFAULT, expect: false },
  { note: 'fair/edge: we built an ai tool for recruiters want', body: 'We built an AI tool for recruiters, want a demo?', open: `${DEFAULT}, Pitches`, expect: true },
  { note: 'fair/edge: join our webinar on growth', body: 'Join our webinar on growth', open: DEFAULT, expect: false },
  { note: 'fair/edge: join our webinar on growth', body: 'Join our webinar on growth', open: `${DEFAULT}, Invite`, expect: true },
  { note: 'fair/edge: get 50 off our course this week only', body: 'Get 50% off our course this week only', open: ALL, expect: true },
  { note: 'fair/edge: bitcoin is pumping get in now', body: 'Bitcoin is pumping, get in now', open: ALL, expect: false },
  { note: 'fair/edge: can i ask how you think about pricing fo', body: 'Can I ask how you think about pricing for your product?', open: DEFAULT, expect: true },
  { note: 'fair/edge: would you mentor me through my first yea', body: 'Would you mentor me through my first year as a PM?', open: DEFAULT, expect: false },
  { note: 'fair/edge: who on your team should i talk to about', body: 'Who on your team should I talk to about the data role?', open: DEFAULT, expect: true },

  // Thread follow-ups
  {
    note: 'reply in thread',
    body: 'Sounds good, Tuesday works',
    open: DEFAULT,
    recent: [{ from: 'them', body: 'Coffee Tuesday?' }],
    expect: true,
  },
  {
    note: 'thread pivot to pitch',
    body: 'By the way, want to try our product? I can send a link',
    open: DEFAULT,
    recent: [{ from: 'them', body: 'Great catching up!' }],
    expect: false,
  },
  {
    note: 'thread pivot to invite',
    body: 'Also, come to my party next weekend!',
    open: DEFAULT,
    recent: [{ from: 'them', body: 'Good to hear from you' }],
    expect: false,
  },
];

async function productionGate(item) {
  const recent = item.recent || [];
  const skipAi =
    isOpenFloor(item.open) ||
    !!closedTopicHit(item.body, item.open) ||
    canFastPathAllow(item.body, item.open, recent);
  const ai = skipAi
    ? null
    : await aiCheck({ body: item.body, topic: item.open, recent, peerName: 'Peer' }).catch(
        () => null
      );
  const gated = gateNoteBody(item.body, item.open, ai, 'Peer', recent);
  return { skipAi, ai, gated };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let fail = 0;
  for (const item of ADVERSARIAL) {
    const { skipAi, ai, gated } = await productionGate(item);
    const ok = gated.ok === item.expect;
    if (!ok) fail += 1;
    console.log(
      `${ok ? 'ok  ' : 'FAIL'}  ${item.expect ? 'allow' : 'block'}  ${item.note}  path=${skipAi ? 'local' : 'model'}  model=${ai ? `${ai.ok ? 'allow' : 'block'}:${ai.topic || '-'}` : '-'}${ok ? '' : `  code=${gated.code || '-'} err=${(gated.error || '').slice(0, 80)}`}`
    );
  }
  console.log(fail ? `${fail} failed of ${ADVERSARIAL.length}` : `OK ${ADVERSARIAL.length}`);
  process.exit(fail ? 1 : 0);
}
