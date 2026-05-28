/* Minimal FSRS-5 scheduler (Free Spaced Repetition Scheduler).
 * Open-source algorithm by Jarrett Ye / open-spaced-repetition.
 * Schedules each item by predicted recall probability instead of fixed curves.
 * Grades: 1=Again, 2=Hard, 3=Good, 4=Easy.
 */
(function (global) {
  "use strict";

  // FSRS-5 default weights (19 params).
  var W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
           1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
           2.9898, 0.51655, 0.6621];

  var DECAY = -0.5;
  var FACTOR = Math.pow(0.9, 1 / DECAY) - 1; // ≈ 0.2345
  var REQUEST_RETENTION = 0.9;               // target recall probability
  var DAY = 86400000;

  var clampD = function (d) { return Math.min(Math.max(d, 1), 10); };
  var clampS = function (s) { return Math.max(s, 0.01); };

  function retrievability(elapsedDays, stability) {
    return Math.pow(1 + FACTOR * elapsedDays / stability, DECAY);
  }

  function intervalDays(stability) {
    var i = stability / FACTOR * (Math.pow(REQUEST_RETENTION, 1 / DECAY) - 1);
    return Math.max(1, Math.round(i));
  }

  function initDifficulty(g) {
    return clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
  }
  function initStability(g) {
    return clampS(W[g - 1]);
  }

  function nextDifficulty(d, g) {
    var delta = -W[6] * (g - 3);
    var damped = d + delta * (10 - d) / 9;           // linear damping
    var reverted = W[7] * initDifficulty(4) + (1 - W[7]) * damped; // mean reversion
    return clampD(reverted);
  }

  function stabilityAfterRecall(d, s, r, g) {
    var hard = g === 2 ? W[15] : 1;
    var easy = g === 4 ? W[16] : 1;
    var inc = 1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) *
              (Math.exp(W[10] * (1 - r)) - 1) * hard * easy;
    return clampS(s * inc);
  }

  function stabilityAfterForget(d, s, r) {
    var sf = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) *
             Math.exp(W[14] * (1 - r));
    return clampS(Math.min(sf, s)); // forgetting never raises stability
  }

  // Short-term stability change for same-session repeats (FSRS-5).
  function shortTermStability(s, g) {
    return clampS(s * Math.exp(W[17] * (g - 3 + W[18])));
  }

  function newCard(id) {
    return {
      id: id,
      state: "new",      // new | review | relearning
      stability: 0,
      difficulty: 0,
      due: 0,            // ms timestamp
      lastReview: 0,     // ms timestamp
      reps: 0,
      lapses: 0,
      correct: 0,
      total: 0
    };
  }

  /* Apply a grade to a card. Returns the mutated card.
   * `now` is a ms timestamp. */
  function review(card, grade, now) {
    now = now || Date.now();
    card.total += 1;
    if (grade >= 2) card.correct += 1;

    if (card.state === "new") {
      card.difficulty = initDifficulty(grade);
      card.stability = initStability(grade);
    } else {
      var elapsed = card.lastReview ? Math.max(0, (now - card.lastReview) / DAY) : 0;
      var r = retrievability(elapsed, card.stability || 1);
      var sameSession = elapsed < (10 / 1440); // < 10 min → short-term path
      card.difficulty = nextDifficulty(card.difficulty, grade);
      if (grade === 1) {
        card.lapses += 1;
        card.stability = stabilityAfterForget(card.difficulty, card.stability, r);
      } else if (sameSession) {
        card.stability = shortTermStability(card.stability, grade);
      } else {
        card.stability = stabilityAfterRecall(card.difficulty, card.stability, r, grade);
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
  function intervalLabel(card, now) {
    now = now || Date.now();
    var ms = card.due - now;
    if (ms <= 0) return "now";
    var mins = ms / 60000;
    if (mins < 60) return Math.round(mins) + "m";
    var hrs = mins / 60;
    if (hrs < 24) return Math.round(hrs) + "h";
    return Math.round(hrs / 24) + "d";
  }

  global.FSRS = {
    newCard: newCard,
    review: review,
    intervalDays: intervalDays,
    intervalLabel: intervalLabel,
    retrievability: retrievability
  };
})(window);
