/* Minimal FSRS-5 scheduler (Free Spaced Repetition Scheduler).
 * Open-source algorithm by Jarrett Ye / open-spaced-repetition.
 * Schedules each item by predicted recall probability instead of fixed curves.
 * Grades: 1=Again, 2=Hard, 3=Good, 4=Easy.
 */

export type CardState = "new" | "review" | "relearning";
export type Grade = 1 | 2 | 3 | 4;

export interface Card {
  id: string;
  state: CardState;
  stability: number;
  difficulty: number;
  due: number; // ms timestamp
  lastReview: number; // ms timestamp
  reps: number;
  lapses: number;
  correct: number;
  total: number;
}

// FSRS-5 default weights (19 params).
const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
  0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655,
  0.6621,
];

const DECAY = -0.5;
const FACTOR = Math.pow(0.9, 1 / DECAY) - 1; // ≈ 0.2345
const REQUEST_RETENTION = 0.9; // target recall probability
const DAY = 86400000;

const clampD = (d: number) => Math.min(Math.max(d, 1), 10);
const clampS = (s: number) => Math.max(s, 0.01);

export function retrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
}

export function intervalDays(stability: number): number {
  const i =
    (stability / FACTOR) * (Math.pow(REQUEST_RETENTION, 1 / DECAY) - 1);
  return Math.max(1, Math.round(i));
}

function initDifficulty(g: number): number {
  return clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
}
function initStability(g: number): number {
  return clampS(W[g - 1]);
}

function nextDifficulty(d: number, g: number): number {
  const delta = -W[6] * (g - 3);
  const damped = d + (delta * (10 - d)) / 9; // linear damping
  const reverted = W[7] * initDifficulty(4) + (1 - W[7]) * damped; // mean reversion
  return clampD(reverted);
}

function stabilityAfterRecall(
  d: number,
  s: number,
  r: number,
  g: number,
): number {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  const inc =
    1 +
    Math.exp(W[8]) *
      (11 - d) *
      Math.pow(s, -W[9]) *
      (Math.exp(W[10] * (1 - r)) - 1) *
      hard *
      easy;
  return clampS(s * inc);
}

function stabilityAfterForget(d: number, s: number, r: number): number {
  const sf =
    W[11] *
    Math.pow(d, -W[12]) *
    (Math.pow(s + 1, W[13]) - 1) *
    Math.exp(W[14] * (1 - r));
  return clampS(Math.min(sf, s)); // forgetting never raises stability
}

// Short-term stability change for same-session repeats (FSRS-5).
function shortTermStability(s: number, g: number): number {
  return clampS(s * Math.exp(W[17] * (g - 3 + W[18])));
}

export function newCard(id: string): Card {
  return {
    id,
    state: "new",
    stability: 0,
    difficulty: 0,
    due: 0,
    lastReview: 0,
    reps: 0,
    lapses: 0,
    correct: 0,
    total: 0,
  };
}

/* Apply a grade to a card. Returns the mutated card.
 * `now` is a ms timestamp. */
export function review(card: Card, grade: Grade, now = Date.now()): Card {
  card.total += 1;
  if (grade >= 2) card.correct += 1;

  if (card.state === "new") {
    card.difficulty = initDifficulty(grade);
    card.stability = initStability(grade);
  } else {
    const elapsed = card.lastReview
      ? Math.max(0, (now - card.lastReview) / DAY)
      : 0;
    const r = retrievability(elapsed, card.stability || 1);
    const sameSession = elapsed < 10 / 1440; // < 10 min → short-term path
    card.difficulty = nextDifficulty(card.difficulty, grade);
    if (grade === 1) {
      card.lapses += 1;
      card.stability = stabilityAfterForget(card.difficulty, card.stability, r);
    } else if (sameSession) {
      card.stability = shortTermStability(card.stability, grade);
    } else {
      card.stability = stabilityAfterRecall(
        card.difficulty,
        card.stability,
        r,
        grade,
      );
    }
  }

  card.reps += 1;
  card.lastReview = now;
  if (grade === 1) {
    card.state = "relearning";
    card.due = now + 5 * 60 * 1000; // resurface ~5 min out (same session)
  } else {
    card.state = "review";
    card.due = now + intervalDays(card.stability) * DAY;
  }
  return card;
}

// Days until next review for display ("due in ...").
export function intervalLabel(card: Card, now = Date.now()): string {
  const ms = card.due - now;
  if (ms <= 0) return "now";
  const mins = ms / 60000;
  if (mins < 60) return Math.round(mins) + "m";
  const hrs = mins / 60;
  if (hrs < 24) return Math.round(hrs) + "h";
  return Math.round(hrs / 24) + "d";
}
