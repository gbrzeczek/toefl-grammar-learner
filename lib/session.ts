// Pure session-building / progress logic, ported from the original app.js.
// No DOM, no persistence — safe to run on client or server.
import { CATEGORIES, ITEMS, type Item } from "./content";
import type { Card } from "./fsrs";

export const SESSION_SIZE = 12;
export const MASTERED_STABILITY = 8; // days of stability ⇒ treat item as "learned"

// ---- lookups ---------------------------------------------------------------
export const itemById: Record<string, Item> = {};
ITEMS.forEach((it) => {
  itemById[it.id] = it;
});

export const catLabel: Record<string, string> = {};
export const catPriority: Record<string, boolean> = {};
CATEGORIES.forEach((c) => {
  catLabel[c.key] = c.label;
  catPriority[c.key] = !!c.priority;
});

export const itemsByCat: Record<string, Item[]> = {};
CATEGORIES.forEach((c) => {
  itemsByCat[c.key] = [];
});
ITEMS.forEach((it) => {
  (itemsByCat[it.cat] || (itemsByCat[it.cat] = [])).push(it);
});

// ---- state shape (mirrors the old localStorage state) ----------------------
export interface CatStat {
  correct: number;
  total: number;
}

export interface ProgressSnapshot {
  cards: Record<string, Card>;
  catStats: Record<string, CatStat>;
  diagnosticDone: boolean;
  streak: number;
  lastStudyDate: string | null;
  totalAnswered: number;
  totalCorrect: number;
}

// Returned by the recordAnswer server action so the client can merge the
// authoritative result into its local snapshot.
export interface RecordAnswerResult {
  card: Card;
  catKey: string;
  catStat: CatStat;
  streak: number;
  lastStudyDate: string;
  totalAnswered: number;
  totalCorrect: number;
}

export function freshSnapshot(): ProgressSnapshot {
  return {
    cards: {},
    catStats: {},
    diagnosticDone: false,
    streak: 0,
    lastStudyDate: null,
    totalAnswered: 0,
    totalCorrect: 0,
  };
}

// ---- date helper -----------------------------------------------------------
export function localDate(ts?: number): string {
  const d = ts ? new Date(ts) : new Date();
  const m = d.getMonth() + 1,
    day = d.getDate();
  return (
    d.getFullYear() +
    "-" +
    (m < 10 ? "0" + m : m) +
    "-" +
    (day < 10 ? "0" + day : day)
  );
}

// ---- stats helpers ---------------------------------------------------------
export function catAccuracy(s: ProgressSnapshot, key: string): number | null {
  const cs = s.catStats[key];
  if (!cs || !cs.total) return null;
  return cs.correct / cs.total;
}

export function dueCount(s: ProgressSnapshot, now = Date.now()): number {
  let n = 0;
  for (const id in s.cards) {
    const c = s.cards[id];
    if (c.state !== "new" && c.due <= now) n++;
  }
  return n;
}

export function seenInCat(s: ProgressSnapshot, key: string): number {
  let n = 0;
  (itemsByCat[key] || []).forEach((it) => {
    if (s.cards[it.id]) n++;
  });
  return n;
}

// mastery 0..1 for a category: blends accuracy with coverage
export function catMastery(s: ProgressSnapshot, key: string): number | null {
  const acc = catAccuracy(s, key);
  if (acc === null) return null;
  const items = itemsByCat[key] || [];
  let mastered = 0;
  items.forEach((it) => {
    const c = s.cards[it.id];
    if (c && c.stability >= MASTERED_STABILITY) mastered++;
  });
  const coverage = items.length ? mastered / items.length : 0;
  return 0.6 * acc + 0.4 * coverage;
}

// ---- session building ------------------------------------------------------
export function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

export function dueCardIds(s: ProgressSnapshot, now = Date.now()): string[] {
  const arr: Card[] = [];
  for (const id in s.cards) {
    const c = s.cards[id];
    if (c.state !== "new" && c.due <= now && itemById[id]) arr.push(c);
  }
  arr.sort((a, b) => a.due - b.due);
  return arr.map((c) => c.id);
}

export function newItemIdsWeighted(
  s: ProgressSnapshot,
  limit: number,
): string[] {
  // Weight unseen items toward weak / priority categories, easier first.
  const buckets: Record<string, { w: number; items: Item[] }> = {};
  CATEGORIES.forEach((c) => {
    const acc = catAccuracy(s, c.key);
    const weakness = acc === null ? 0.5 : 1 - acc; // unseen ⇒ neutral
    const w = 1 + 2 * weakness + (catPriority[c.key] ? 0.6 : 0);
    buckets[c.key] = { w, items: [] };
  });
  ITEMS.forEach((it) => {
    if (!s.cards[it.id] && buckets[it.cat]) buckets[it.cat].items.push(it);
  });
  Object.keys(buckets).forEach((k) => {
    buckets[k].items.sort((a, b) => a.d - b.d); // easier (lower d) first
  });
  const chosen: string[] = [];
  let keys = Object.keys(buckets).filter((k) => buckets[k].items.length);
  while (chosen.length < limit && keys.length) {
    const total = keys.reduce((sum, k) => sum + buckets[k].w, 0);
    let r = Math.random() * total,
      k = keys[0];
    for (let i = 0; i < keys.length; i++) {
      r -= buckets[keys[i]].w;
      if (r <= 0) {
        k = keys[i];
        break;
      }
    }
    chosen.push(buckets[k].items.shift()!.id);
    if (!buckets[k].items.length) keys = keys.filter((x) => x !== k);
  }
  return chosen;
}

export function buildSession(s: ProgressSnapshot, mode: string): string[] {
  if (mode === "review") return dueCardIds(s).slice(0, 30);
  // mixed daily session: due first, then new toward weak areas
  const due = dueCardIds(s);
  let ids = due.slice(0, SESSION_SIZE);
  if (ids.length < SESSION_SIZE) {
    ids = ids.concat(newItemIdsWeighted(s, SESSION_SIZE - ids.length));
  }
  return shuffle(ids);
}

export function buildDiagnostic(): string[] {
  const ids: string[] = [];
  CATEGORIES.forEach((c) => {
    let pool = (itemsByCat[c.key] || []).filter((it) => it.d <= 2);
    if (!pool.length) pool = itemsByCat[c.key] || [];
    if (pool.length) ids.push(pool[Math.floor(Math.random() * pool.length)].id);
  });
  return shuffle(ids);
}

export function buildCategory(key: string): string[] {
  const items = (itemsByCat[key] || []).slice();
  items.sort((a, b) => a.d - b.d);
  return items.map((it) => it.id);
}

// ---- ranking / progress ----------------------------------------------------
export interface RankedCategory {
  key: string;
  label: string;
  mastery: number | null;
  acc: number | null;
  seen: number;
  total: number;
}

export function rankedCategories(s: ProgressSnapshot): RankedCategory[] {
  return CATEGORIES.map((c) => ({
    key: c.key,
    label: c.label,
    mastery: catMastery(s, c.key),
    acc: catAccuracy(s, c.key),
    seen: seenInCat(s, c.key),
    total: (itemsByCat[c.key] || []).length,
  })).sort((a, b) => {
    const am = a.mastery === null ? 2 : a.mastery,
      bm = b.mastery === null ? 2 : b.mastery;
    return am - bm;
  });
}

export function masteryClass(m: number | null): string {
  if (m === null) return "none";
  if (m < 0.5) return "weak";
  if (m < 0.8) return "mid";
  return "strong";
}

// ---- error_id parsing ------------------------------------------------------
export interface ErrorToken {
  text?: string;
  key?: string;
  phrase?: string;
}

export function parseErrorId(q: string): {
  tokens: ErrorToken[];
  parts: Record<string, string>;
} {
  const re = /\[([^\]]+):([A-D])\]/g;
  const parts: Record<string, string> = {};
  const tokens: ErrorToken[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q))) {
    if (m.index > last) tokens.push({ text: q.slice(last, m.index) });
    tokens.push({ key: m[2], phrase: m[1] });
    parts[m[2]] = m[1];
    last = re.lastIndex;
  }
  if (last < q.length) tokens.push({ text: q.slice(last) });
  return { tokens, parts };
}
