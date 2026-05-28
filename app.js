/* TOEFL ITP Grammar Trainer — app logic.
 * No backend, no network. State persists in localStorage.
 */
(function () {
  "use strict";

  var STORAGE_KEY = "toefl_itp_trainer_v1";
  var SESSION_SIZE = 12;
  var MASTERED_STABILITY = 8; // days of stability ⇒ treat item as "learned"

  // ---- lookups -------------------------------------------------------------
  var ITEMS = window.ITEMS;
  var CATEGORIES = window.CATEGORIES;
  var itemById = {};
  ITEMS.forEach(function (it) { itemById[it.id] = it; });
  var catLabel = {};
  var catPriority = {};
  CATEGORIES.forEach(function (c) { catLabel[c.key] = c.label; catPriority[c.key] = !!c.priority; });
  var itemsByCat = {};
  CATEGORIES.forEach(function (c) { itemsByCat[c.key] = []; });
  ITEMS.forEach(function (it) { (itemsByCat[it.cat] || (itemsByCat[it.cat] = [])).push(it); });

  // ---- state ---------------------------------------------------------------
  var state = load();

  function freshState() {
    return {
      version: 1,
      cards: {},                 // id -> FSRS card (only seen items)
      catStats: {},              // catKey -> {correct, total}
      diagnosticDone: false,
      streak: 0,
      lastStudyDate: null,
      totalAnswered: 0,
      totalCorrect: 0
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      var s = JSON.parse(raw);
      return Object.assign(freshState(), s);
    } catch (e) { return freshState(); }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function resetAll() {
    state = freshState();
    save();
    nav("home");
  }

  // ---- date / streak -------------------------------------------------------
  function localDate(ts) {
    var d = ts ? new Date(ts) : new Date();
    var m = (d.getMonth() + 1), day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
  }
  function markStudiedToday() {
    var today = localDate();
    if (state.lastStudyDate === today) return;
    var yesterday = localDate(Date.now() - 86400000);
    state.streak = (state.lastStudyDate === yesterday) ? state.streak + 1 : 1;
    state.lastStudyDate = today;
  }

  // ---- stats helpers -------------------------------------------------------
  function catAccuracy(key) {
    var s = state.catStats[key];
    if (!s || !s.total) return null;
    return s.correct / s.total;
  }
  function dueCount() {
    var now = Date.now(), n = 0;
    for (var id in state.cards) {
      var c = state.cards[id];
      if (c.state !== "new" && c.due <= now) n++;
    }
    return n;
  }
  function seenInCat(key) {
    var n = 0;
    (itemsByCat[key] || []).forEach(function (it) { if (state.cards[it.id]) n++; });
    return n;
  }
  // mastery 0..1 for a category: blends accuracy with coverage
  function catMastery(key) {
    var acc = catAccuracy(key);
    if (acc === null) return null;
    var items = itemsByCat[key] || [];
    var mastered = 0;
    items.forEach(function (it) {
      var c = state.cards[it.id];
      if (c && c.stability >= MASTERED_STABILITY) mastered++;
    });
    var coverage = items.length ? mastered / items.length : 0;
    return 0.6 * acc + 0.4 * coverage;
  }

  // ---- session building ----------------------------------------------------
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function dueCardIds() {
    var now = Date.now(), arr = [];
    for (var id in state.cards) {
      var c = state.cards[id];
      if (c.state !== "new" && c.due <= now && itemById[id]) arr.push(c);
    }
    arr.sort(function (a, b) { return a.due - b.due; });
    return arr.map(function (c) { return c.id; });
  }

  function newItemIdsWeighted(limit) {
    // Weight unseen items toward weak / priority categories, easier first.
    var buckets = {};
    CATEGORIES.forEach(function (c) {
      var acc = catAccuracy(c.key);
      var weakness = acc === null ? 0.5 : (1 - acc);   // unseen ⇒ neutral
      var w = 1 + 2 * weakness + (catPriority[c.key] ? 0.6 : 0);
      buckets[c.key] = { w: w, items: [] };
    });
    ITEMS.forEach(function (it) {
      if (!state.cards[it.id] && buckets[it.cat]) buckets[it.cat].items.push(it);
    });
    Object.keys(buckets).forEach(function (k) {
      buckets[k].items.sort(function (a, b) { return a.d - b.d; }); // easier (lower d) first
    });
    var chosen = [];
    var keys = Object.keys(buckets).filter(function (k) { return buckets[k].items.length; });
    while (chosen.length < limit && keys.length) {
      var total = keys.reduce(function (s, k) { return s + buckets[k].w; }, 0);
      var r = Math.random() * total, k = keys[0];
      for (var i = 0; i < keys.length; i++) { r -= buckets[keys[i]].w; if (r <= 0) { k = keys[i]; break; } }
      chosen.push(buckets[k].items.shift().id);
      if (!buckets[k].items.length) keys = keys.filter(function (x) { return x !== k; });
    }
    return chosen;
  }

  function buildSession(mode) {
    if (mode === "review") return dueCardIds().slice(0, 30);
    // mixed daily session: due first, then new toward weak areas
    var due = dueCardIds();
    var ids = due.slice(0, SESSION_SIZE);
    if (ids.length < SESSION_SIZE) {
      ids = ids.concat(newItemIdsWeighted(SESSION_SIZE - ids.length));
    }
    return shuffle(ids);
  }

  function buildDiagnostic() {
    var ids = [];
    CATEGORIES.forEach(function (c) {
      var pool = (itemsByCat[c.key] || []).filter(function (it) { return it.d <= 2; });
      if (!pool.length) pool = itemsByCat[c.key] || [];
      if (pool.length) ids.push(pool[Math.floor(Math.random() * pool.length)].id);
    });
    return shuffle(ids);
  }

  function buildCategory(key) {
    var items = (itemsByCat[key] || []).slice();
    // prefer due + unseen in this category, easier first
    items.sort(function (a, b) { return a.d - b.d; });
    return items.map(function (it) { return it.id; });
  }

  // ---- recording an answer -------------------------------------------------
  function recordAnswer(item, grade) {
    markStudiedToday();
    var correct = grade >= 2;
    var card = state.cards[item.id] || (state.cards[item.id] = window.FSRS.newCard(item.id));
    window.FSRS.review(card, grade, Date.now());
    var cs = state.catStats[item.cat] || (state.catStats[item.cat] = { correct: 0, total: 0 });
    cs.total++; if (correct) cs.correct++;
    state.totalAnswered++; if (correct) state.totalCorrect++;
    save();
  }

  // ---- markup helpers ------------------------------------------------------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function parseErrorId(q) {
    var re = /\[([^\]]+):([A-D])\]/g, parts = {}, tokens = [], last = 0, m;
    while ((m = re.exec(q))) {
      if (m.index > last) tokens.push({ text: q.slice(last, m.index) });
      tokens.push({ key: m[2], phrase: m[1] });
      parts[m[2]] = m[1];
      last = re.lastIndex;
    }
    if (last < q.length) tokens.push({ text: q.slice(last) });
    return { tokens: tokens, parts: parts };
  }
  function masteryClass(m) {
    if (m === null) return "none";
    if (m < 0.5) return "weak";
    if (m < 0.8) return "mid";
    return "strong";
  }

  var view = document.getElementById("view");
  function setView(html) { view.innerHTML = html; window.scrollTo(0, 0); }

  function updateTopbar() {
    document.getElementById("stat-due").textContent = dueCount();
    document.getElementById("stat-streak").textContent = state.streak;
  }

  // ---- HOME ----------------------------------------------------------------
  function renderHome() {
    detachKeys();
    var due = dueCount();
    var html = "";

    if (!state.diagnosticDone) {
      html += '<div class="card hero">' +
        '<span class="pill">Start here</span>' +
        '<h1>Find her weak spots in 2 minutes</h1>' +
        '<p class="lead">A quick placement check covers all 16 ITP grammar areas, then the app focuses each day on whatever needs the most work.</p>' +
        '<div class="btn-row mt">' +
          '<button class="btn lg" id="go-diag">Take the placement check</button>' +
          '<button class="btn ghost" id="skip-diag">Skip &amp; just practice</button>' +
        '</div></div>';
      setView(html);
      document.getElementById("go-diag").onclick = function () { startSession("diagnostic"); };
      document.getElementById("skip-diag").onclick = function () { state.diagnosticDone = true; save(); nav("home"); };
      updateTopbar();
      return;
    }

    // dashboard
    html += '<div class="card hero">' +
      '<span class="pill">' + (state.streak > 0 ? state.streak + "-day streak · " : "") +
        state.totalAnswered + ' answered</span>' +
      '<h1>Ready for today\'s practice?</h1>' +
      '<p class="lead">A focused set mixes review of what she\'s missed with new drills in her weakest areas.</p>' +
      '</div>';

    html += '<div class="action-grid">' +
      '<div class="action-tile" id="t-today">' +
        '<div class="t-title">Today\'s session</div>' +
        '<div class="t-sub">~12 questions · review + new, targeted</div></div>' +
      '<div class="action-tile ' + (due ? "" : "disabled") + '" id="t-review">' +
        '<div class="t-title">Review due' + (due ? '<span class="badge-count">' + due + '</span>' : '') + '</div>' +
        '<div class="t-sub">' + (due ? "Items scheduled by spaced repetition" : "Nothing due right now") + '</div></div>' +
      '<div class="action-tile" id="t-progress">' +
        '<div class="t-title">Progress &amp; weak areas</div>' +
        '<div class="t-sub">See mastery per grammar topic</div></div>' +
      '<div class="action-tile" id="t-redo">' +
        '<div class="t-title">Re-run placement check</div>' +
        '<div class="t-sub">Re-measure across all topics</div></div>' +
      '</div>';

    // top weak areas preview
    var ranked = rankedCategories().filter(function (r) { return r.mastery !== null; });
    if (ranked.length) {
      html += '<div class="card mt"><h3>Weakest areas</h3><div class="mastery-list">';
      ranked.slice(0, 4).forEach(function (r) { html += masteryRow(r); });
      html += '</div></div>';
    }

    setView(html);
    document.getElementById("t-today").onclick = function () { startSession("mixed"); };
    if (due) document.getElementById("t-review").onclick = function () { startSession("review"); };
    document.getElementById("t-progress").onclick = function () { nav("progress"); };
    document.getElementById("t-redo").onclick = function () { startSession("diagnostic"); };
    updateTopbar();
  }

  function rankedCategories() {
    return CATEGORIES.map(function (c) {
      return { key: c.key, label: c.label, mastery: catMastery(c.key),
               acc: catAccuracy(c.key), seen: seenInCat(c.key), total: (itemsByCat[c.key] || []).length };
    }).sort(function (a, b) {
      var am = a.mastery === null ? 2 : a.mastery, bm = b.mastery === null ? 2 : b.mastery;
      return am - bm;
    });
  }

  function masteryRow(r) {
    var pct = r.mastery === null ? null : Math.round(r.mastery * 100);
    var cls = masteryClass(r.mastery);
    var label = esc(r.label) + (catPriority[r.key] ? '' : '');
    return '<div class="mastery-row">' +
      '<span class="mastery-name">' + label +
        (r.mastery !== null && r.mastery < 0.5 ? '<span class="tag-weak">focus</span>' : '') + '</span>' +
      '<span class="mastery-pct">' + (pct === null ? "—" : pct + "%") + '</span>' +
      '<div class="mastery-track"><div class="mastery-fill ' + cls + '" style="width:' +
        (pct === null ? 0 : pct) + '%"></div></div></div>';
  }

  // ---- PROGRESS ------------------------------------------------------------
  function renderProgress() {
    detachKeys();
    var ranked = rankedCategories();
    var html = '<div class="card"><h2>Progress</h2>' +
      '<div class="kv"><span class="k">Questions answered</span><span class="v">' + state.totalAnswered + '</span></div>' +
      '<div class="kv"><span class="k">Overall accuracy</span><span class="v">' +
        (state.totalAnswered ? Math.round(state.totalCorrect / state.totalAnswered * 100) + "%" : "—") + '</span></div>' +
      '<div class="kv"><span class="k">Items in review schedule</span><span class="v">' +
        Object.keys(state.cards).length + " / " + ITEMS.length + '</span></div>' +
      '<div class="kv"><span class="k">Day streak</span><span class="v">' + state.streak + '</span></div>' +
      '</div>';

    html += '<div class="card"><h3>By topic — tap to drill</h3><div class="mastery-list">';
    ranked.forEach(function (r) {
      html += '<div data-cat="' + r.key + '" class="cat-drill" style="cursor:pointer">' + masteryRow(r) + '</div>';
    });
    html += '</div><p class="small muted mt">Tap any topic to practise just that area.</p></div>';

    html += '<div class="card center"><button class="btn secondary" id="back-home">Back to home</button> ' +
      '<button class="btn ghost" id="reset">Reset all progress</button></div>';

    setView(html);
    document.getElementById("back-home").onclick = function () { nav("home"); };
    document.getElementById("reset").onclick = function () {
      if (confirm("Erase all saved progress on this device?")) resetAll();
    };
    Array.prototype.forEach.call(document.querySelectorAll(".cat-drill"), function (el) {
      el.onclick = function () { startSession("cat:" + el.getAttribute("data-cat")); };
    });
    updateTopbar();
  }

  // ---- SESSION -------------------------------------------------------------
  var session = null;

  function startSession(mode) {
    var ids, kind = mode, title = "";
    if (mode === "diagnostic") { ids = buildDiagnostic(); title = "Placement check"; }
    else if (mode === "review") { ids = buildSession("review"); title = "Review"; }
    else if (mode.indexOf("cat:") === 0) {
      var key = mode.slice(4); ids = buildCategory(key); title = catLabel[key];
    } else { ids = buildSession("mixed"); title = "Practice"; }

    if (!ids.length) {
      setView('<div class="card empty"><div class="big">✓</div><p>Nothing to practise here right now.</p>' +
        '<button class="btn" id="b">Back to home</button></div>');
      document.getElementById("b").onclick = function () { nav("home"); };
      return;
    }
    session = { ids: ids, idx: 0, mode: kind, title: title, answered: 0, correct: 0,
                byCat: {}, requeued: {}, answeredState: false };
    nav("session");
  }

  function renderSession() {
    if (!session || session.idx >= session.ids.length) return renderSessionResults();
    var item = itemById[session.ids[session.idx]];
    if (!item) { session.idx++; return renderSession(); }
    session.current = item;
    session.answeredState = false;

    var total = session.ids.length;
    var pct = Math.round(session.idx / total * 100);
    var hint = item.type === "completion"
      ? "Choose the option that correctly completes the sentence."
      : "One of the underlined parts is wrong. Tap it.";

    var stemHtml, choicesHtml;
    if (item.type === "completion") {
      var segs = item.q.split("____");
      stemHtml = esc(segs[0]) + '<span class="blank" id="blank">&nbsp;</span>' + esc(segs[1] || "");
      choicesHtml = item.choices.map(function (ch, i) {
        return '<button class="choice" data-i="' + i + '"><span class="key">' +
          String.fromCharCode(65 + i) + '</span><span>' + esc(ch) + '</span></button>';
      }).join("");
    } else {
      var p = parseErrorId(item.q);
      stemHtml = p.tokens.map(function (t) {
        if (t.text !== undefined) return esc(t.text);
        return '<span class="uline" data-k="' + t.key + '">' + esc(t.phrase) +
          '<sup>&nbsp;' + t.key + '</sup></span>';
      }).join("");
      choicesHtml = ["A", "B", "C", "D"].map(function (k) {
        return '<button class="choice" data-k="' + k + '"><span class="key">' + k + '</span><span>' +
          esc(p.parts[k] || "") + '</span></button>';
      }).join("");
      session._parts = p.parts;
    }

    var titleBit = session.mode === "diagnostic"
      ? "Placement" : esc(session.title);
    setView(
      '<div class="session-head">' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="session-count">' + (session.idx + 1) + " / " + total + '</span>' +
      '</div>' +
      '<div class="card">' +
        '<div class="cat-label">' + esc(catLabel[item.cat]) + ' · ' + titleBit + '</div>' +
        '<p class="qtype-hint">' + hint + '</p>' +
        '<div class="stem">' + stemHtml + '</div>' +
        '<div class="choices" id="choices">' + choicesHtml + '</div>' +
        '<div id="fb"></div>' +
      '</div>'
    );

    Array.prototype.forEach.call(document.querySelectorAll("#choices .choice"), function (btn) {
      btn.onclick = function () { onChoose(item, btn); };
    });
    // clicking the underlined part also answers (error_id)
    Array.prototype.forEach.call(document.querySelectorAll(".stem .uline"), function (el) {
      el.onclick = function () {
        var k = el.getAttribute("data-k");
        var btn = document.querySelector('#choices .choice[data-k="' + k + '"]');
        if (btn) onChoose(item, btn);
      };
    });
    attachKeys();
    updateTopbar();
  }

  function onChoose(item, btn) {
    if (session.answeredState) return;
    session.answeredState = true;

    var correct, chosenKey = null, chosenIdx = null;
    if (item.type === "completion") {
      chosenIdx = parseInt(btn.getAttribute("data-i"), 10);
      correct = chosenIdx === item.answer;
    } else {
      chosenKey = btn.getAttribute("data-k");
      correct = chosenKey === item.answer;
    }

    // lock + colour choices
    Array.prototype.forEach.call(document.querySelectorAll("#choices .choice"), function (b) {
      b.classList.add("locked");
      var isCorrect = item.type === "completion"
        ? parseInt(b.getAttribute("data-i"), 10) === item.answer
        : b.getAttribute("data-k") === item.answer;
      var isChosen = b === btn;
      if (isCorrect) b.classList.add("correct");
      else if (isChosen) b.classList.add("wrong");
      else b.classList.add("dim");
    });

    // fill blank for completion
    if (item.type === "completion") {
      var blank = document.getElementById("blank");
      if (blank) { blank.textContent = item.choices[item.answer]; blank.classList.add("filled"); }
    } else {
      // highlight the wrong underlined part in red, correct context stays
      var ul = document.querySelector('.stem .uline[data-k="' + item.answer + '"]');
      if (ul) ul.style.borderBottomColor = "var(--bad)";
    }

    // feedback panel
    var corrLine = "";
    if (item.type === "error_id") {
      var wrongPhrase = session._parts[item.answer];
      corrLine = '<div class="correction-line"><span class="was">' + esc(wrongPhrase) +
        '</span> &rarr; <span class="now">' + esc(item.correction) + '</span></div>';
    }
    var fb = document.getElementById("fb");
    fb.innerHTML =
      '<div class="feedback ' + (correct ? "ok" : "no") + '">' +
        '<div class="fb-head">' + (correct ? "Correct" : "Not quite") + '</div>' +
        '<div class="fb-body">' + esc(item.exp) + corrLine + '</div>' +
      '</div>' +
      '<div class="session-actions">' +
        (correct
          ? '<button class="btn" id="cont">Continue</button><button class="btn ghost" id="easy">Too easy</button>'
          : '<button class="btn" id="cont">Got it — show again later</button>') +
      '</div>';

    document.getElementById("cont").onclick = function () { finishItem(item, correct ? 3 : 1); };
    if (correct) document.getElementById("easy").onclick = function () { finishItem(item, 4); };

    // tally (first attempt only counts toward session accuracy)
    session.answered++;
    if (correct) session.correct++;
    var bc = session.byCat[item.cat] || (session.byCat[item.cat] = { c: 0, t: 0 });
    bc.t++; if (correct) bc.c++;
  }

  function finishItem(item, grade) {
    recordAnswer(item, grade);
    // requeue missed items once for immediate re-practice (not during the fixed-length diagnostic)
    if (grade === 1 && session.mode !== "diagnostic" && !session.requeued[item.id]) {
      session.requeued[item.id] = true;
      var pos = Math.min(session.idx + 3, session.ids.length);
      session.ids.splice(pos, 0, item.id);
    }
    session.idx++;
    renderSession();
  }

  function renderSessionResults() {
    detachKeys();
    if (session.mode === "diagnostic") { state.diagnosticDone = true; save(); return renderDiagnosticResults(); }
    var acc = session.answered ? Math.round(session.correct / session.answered * 100) : 0;
    var rows = Object.keys(session.byCat).map(function (k) {
      var b = session.byCat[k];
      return '<div class="kv"><span class="k">' + esc(catLabel[k]) + '</span><span class="v">' +
        b.c + "/" + b.t + '</span></div>';
    }).join("");
    setView(
      '<div class="card">' +
        '<div class="result-big">' + acc + '%</div>' +
        '<div class="result-sub">' + session.correct + " of " + session.answered + " correct this session</div>" +
        rows +
      '</div>' +
      '<div class="card center">' +
        '<div class="btn-row" style="justify-content:center">' +
          '<button class="btn" id="again">Another session</button>' +
          '<button class="btn secondary" id="home">Home</button>' +
        '</div></div>'
    );
    document.getElementById("again").onclick = function () { startSession("mixed"); };
    document.getElementById("home").onclick = function () { nav("home"); };
    updateTopbar();
  }

  function renderDiagnosticResults() {
    detachKeys();
    var ranked = rankedCategories().filter(function (r) { return r.acc !== null; });
    var weak = ranked.filter(function (r) { return r.acc < 0.6; }).slice(0, 5);
    var html = '<div class="card">' +
      '<h2>Placement complete</h2>' +
      '<p class="lead">Here\'s where to focus. Daily sessions will automatically weight these areas — and resurface anything missed using spaced repetition.</p>';
    if (weak.length) {
      html += '<h3 class="mt">Focus areas</h3><div class="mastery-list">';
      weak.forEach(function (r) { html += masteryRow(r); });
      html += '</div>';
    } else {
      html += '<p class="lead">Strong across the board — nice. Daily practice will keep it sharp and stretch the harder items.</p>';
    }
    html += '</div><div class="card center"><button class="btn lg" id="start">Start first session</button></div>';
    setView(html);
    document.getElementById("start").onclick = function () { startSession("mixed"); };
    updateTopbar();
  }

  // ---- keyboard ------------------------------------------------------------
  function keyHandler(e) {
    if (!session || !session.current) return;
    var item = session.current;
    if (!session.answeredState) {
      var n = -1;
      if (e.key >= "1" && e.key <= "4") n = parseInt(e.key, 10) - 1;
      var L = e.key.toLowerCase();
      if (L >= "a" && L <= "d") n = L.charCodeAt(0) - 97;
      if (n < 0) return;
      var btn = item.type === "completion"
        ? document.querySelector('#choices .choice[data-i="' + n + '"]')
        : document.querySelector('#choices .choice[data-k="' + "ABCD"[n] + '"]');
      if (btn) { e.preventDefault(); onChoose(item, btn); }
    } else {
      if (e.key === "Enter") { e.preventDefault(); var c = document.getElementById("cont"); if (c) c.click(); }
      else if (e.key.toLowerCase() === "e") { var ez = document.getElementById("easy"); if (ez) ez.click(); }
    }
  }
  var keysAttached = false;
  function attachKeys() { if (!keysAttached) { document.addEventListener("keydown", keyHandler); keysAttached = true; } }
  function detachKeys() { if (keysAttached) { document.removeEventListener("keydown", keyHandler); keysAttached = false; } }

  // ---- router --------------------------------------------------------------
  function nav(v) {
    if (v === "home") renderHome();
    else if (v === "progress") renderProgress();
    else if (v === "session") renderSession();
  }

  document.getElementById("brand-home").onclick = function () { detachKeys(); session = null; nav("home"); };

  // boot
  nav("home");
})();
