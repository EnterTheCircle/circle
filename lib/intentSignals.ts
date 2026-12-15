/**
 * First-party intent log for vague retention notifications (Proposal Item 6).
 * Never stores third-party or cross-app data.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { coarseTitle } from '@/lib/circleLayers';

const KEY = 'circle.intent.v1';

export type IntentEvent = {
  id: string;
  kind: 'search' | 'profile_view' | 'save' | 'linger';
  /** Broad category only — never a person name. */
  category: string;
  at: number;
};

async function load(): Promise<IntentEvent[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    return JSON.parse(raw) as IntentEvent[];
  } catch {
    return [];
  }
}

async function save(events: IntentEvent[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(events.slice(0, 200)));
}

export async function recordIntent(opts: {
  kind: IntentEvent['kind'];
  professionOrQuery?: string;
  city?: string;
}): Promise<void> {
  const category = coarseTitle(opts.professionOrQuery || opts.city || 'Professional');
  const events = await load();
  events.unshift({
    id: `intent-${Date.now()}`,
    kind: opts.kind,
    category,
    at: Date.now(),
  });
  await save(events);
}

/** Pick a vague notification body from recent first-party intent. */
export async function vagueRetentionCopy(): Promise<{ title: string; body: string } | null> {
  const events = await load();
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = events.filter((e) => e.at >= weekAgo);
  if (recent.length < 2) return null;

  const counts = new Map<string, number>();
  for (const e of recent) {
    counts.set(e.category, (counts.get(e.category) || 0) + 1);
  }
  let top = '';
  let max = 0;
  for (const [cat, n] of counts) {
    if (n > max) {
      top = cat;
      max = n;
    }
  }
  if (!top || max < 2) return null;

  return {
    title: 'Someone in reach',
    body: `A few people in ${top} are closer than you think. Open Circle when you’re ready.`,
  };
}
