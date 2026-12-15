/**
 * Light spelling assist for Circle Notes — spelling only, not grammar.
 * Suggests only when something clearly looks mistyped or truncated.
 * No suggestion → send proceeds with no extra step.
 */

type Edit = {
  start: number;
  end: number;
  from: string;
  to: string;
};

export type SpellSuggestion = {
  original: string;
  corrected: string;
  edits: Edit[];
};

/** Truncated / mistyped openers people type on a phone. */
const OPENER_FIX: Record<string, string> = {
  h: 'Hi',
  he: 'Hey',
  hel: 'Hello',
  hell: 'Hello',
  helllo: 'Hello',
  helo: 'Hello',
  hii: 'Hi',
  hiii: 'Hi',
  heyh: 'Hey',
  heyy: 'Hey',
  howdyy: 'Howdy',
};

/** High-frequency spelling fixes for short notes (not grammar). */
const WORD_FIX: Record<string, string> = {
  teh: 'the',
  thier: 'their',
  thne: 'then',
  recieve: 'receive',
  recieved: 'received',
  wierd: 'weird',
  definately: 'definitely',
  seperate: 'separate',
  occassion: 'occasion',
  tommorow: 'tomorrow',
  tommorrow: 'tomorrow',
  tmmrw: 'tomorrow',
  tmrw: 'tomorrow',
  tomorow: 'tomorrow',
  truely: 'truly',
  freind: 'friend',
  freinds: 'friends',
  becuase: 'because',
  beacuse: 'because',
  becasue: 'because',
  atleast: 'at least',
  aswell: 'as well',
  allways: 'always',
  alittle: 'a little',
  somthing: 'something',
  somehting: 'something',
  anyting: 'anything',
  everyting: 'everything',
  intersted: 'interested',
  intrested: 'interested',
  oppurtunity: 'opportunity',
  oppertunity: 'opportunity',
  oportuntiy: 'opportunity',
  mentorshipp: 'mentorship',
  colaborate: 'collaborate',
  collabration: 'collaboration',
  availible: 'available',
  avaliable: 'available',
  connec: 'connect',
  conect: 'connect',
  greaat: 'great',
  greta: 'great',
  thansk: 'thanks',
  thanjs: 'thanks',
  thx: 'thanks',
  pls: 'please',
  plz: 'please',
  catchingup: 'catching up',
  catchup: 'catch up',
  checkup: 'check in',
  touchbase: 'touch base',
};

function preserveCase(original: string, replacement: string): string {
  if (!original) return replacement;
  if (original === original.toUpperCase() && original.length > 1) return replacement.toUpperCase();
  if (original[0] === original[0].toUpperCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/**
 * Suggest a spelling-only correction. Returns null when the note looks fine.
 */
export function suggestNoteSpelling(raw: string): SpellSuggestion | null {
  const original = String(raw || '').trim();
  if (!original || original.length > 280) return null;

  const edits: Edit[] = [];
  let corrected = '';
  const re = /(\s+|[^\s]+)/g;
  let m: RegExpExecArray | null;
  let isFirstWord = true;

  while ((m = re.exec(original))) {
    const token = m[0];
    if (/^\s+$/.test(token)) {
      corrected += token;
      continue;
    }

    const punct = token.match(/^([("'']*)(.*?)([)\[\].,!?;:'"]*)$/);
    const lead = punct?.[1] || '';
    const core = punct?.[2] || token;
    const trail = punct?.[3] || '';
    const key = core.toLowerCase().replace(/’/g, "'");

    let next = core;
    if (isFirstWord && OPENER_FIX[key]) {
      next = preserveCase(core, OPENER_FIX[key]);
    } else if (WORD_FIX[key]) {
      next = preserveCase(core, WORD_FIX[key]);
    } else if (isFirstWord && /^[a-z]$/i.test(core)) {
      next = preserveCase(core, 'Hi');
    }

    const piece = lead + next + trail;
    if (next !== core) {
      const start = corrected.length + lead.length;
      edits.push({
        start,
        end: start + next.length,
        from: core,
        to: next,
      });
    }
    corrected += piece;
    isFirstWord = false;
  }

  if (!edits.length || corrected === original) return null;
  return { original, corrected, edits };
}

/** Split corrected text into runs for underline rendering. */
export function spellHighlightRuns(
  corrected: string,
  edits: Edit[]
): { text: string; fixed: boolean }[] {
  if (!edits.length) return [{ text: corrected, fixed: false }];
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  const runs: { text: string; fixed: boolean }[] = [];
  let cursor = 0;
  for (const e of sorted) {
    if (e.start > cursor) {
      runs.push({ text: corrected.slice(cursor, e.start), fixed: false });
    }
    runs.push({ text: corrected.slice(e.start, e.end), fixed: true });
    cursor = e.end;
  }
  if (cursor < corrected.length) {
    runs.push({ text: corrected.slice(cursor), fixed: false });
  }
  return runs.filter((r) => r.text.length > 0);
}
