"use client";

import { useEffect, useRef, useState } from "react";
import {
  catLabel,
  itemById,
  parseErrorId,
  rankedCategories,
  type ProgressSnapshot,
} from "@/lib/session";
import type { Grade } from "@/lib/fsrs";
import { MasteryRow } from "./MasteryRow";

const QUESTION_TIME = 37; // seconds — matches TOEFL ITP pace (~40 Qs in 25 min)

interface SessionConfig {
  ids: string[];
  mode: string;
  title: string;
  timed?: boolean;
}

interface Props {
  config: SessionConfig;
  snapshot: ProgressSnapshot;
  onRecord: (itemId: string, grade: Grade) => Promise<void>;
  onDiagnosticDone: () => Promise<void>;
  onStartSession: (mode: string) => void;
  onHome: () => void;
}

interface AnswerState {
  correct: boolean;
  chosenKey: string | null;
  chosenIdx: number | null;
}

export default function Session({
  config,
  snapshot,
  onRecord,
  onDiagnosticDone,
  onStartSession,
  onHome,
}: Props) {
  const [ids, setIds] = useState<string[]>(config.ids);
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState<AnswerState | null>(null);
  const [done, setDone] = useState(false);
  const [answered, setAnswered] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [byCat, setByCat] = useState<Record<string, { c: number; t: number }>>(
    {},
  );
  const requeued = useRef<Record<string, boolean>>({});
  const submitting = useRef(false);
  const questionStartRef = useRef(Date.now());
  const questionTimesRef = useRef<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME);
  const [timedOut, setTimedOut] = useState(false);
  const missedIds = useRef<string[]>([]);
  const [showingMistakes, setShowingMistakes] = useState(false);

  const item = !done && idx < ids.length ? itemById[ids[idx]] : null;

  // skip any unknown ids gracefully
  useEffect(() => {
    if (!done && idx < ids.length && !itemById[ids[idx]]) {
      setIdx((i) => i + 1);
    }
  }, [idx, ids, done]);

  // Timed-mode countdown
  useEffect(() => {
    if (!config.timed || done || !item || answer) return;

    questionStartRef.current = Date.now();
    setTimeLeft(QUESTION_TIME);
    setTimedOut(false);

    const interval = setInterval(() => {
      const elapsed = (Date.now() - questionStartRef.current) / 1000;
      setTimeLeft(Math.max(0, QUESTION_TIME - elapsed));
    }, 100);

    const timeout = setTimeout(() => {
      setTimedOut(true);
      if (!missedIds.current.includes(item.id)) missedIds.current.push(item.id);
      setAnswer({ correct: false, chosenKey: null, chosenIdx: null });
      setAnswered((a) => a + 1);
      setByCat((prev) => {
        const cat = item.cat;
        const b = prev[cat] || { c: 0, t: 0 };
        return { ...prev, [cat]: { c: b.c, t: b.t + 1 } };
      });
      questionTimesRef.current.push(QUESTION_TIME);
    }, QUESTION_TIME * 1000);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, done, answer, config.timed]);

  function choose(chosenKey: string | null, chosenIdx: number | null) {
    if (answer || !item) return;
    if (config.timed) {
      const elapsed = (Date.now() - questionStartRef.current) / 1000;
      questionTimesRef.current.push(Math.min(elapsed, QUESTION_TIME));
    }
    const isCorrect =
      item.type === "completion"
        ? chosenIdx === item.answer
        : chosenKey === item.answer;
    setAnswer({ correct: isCorrect, chosenKey, chosenIdx });
    setAnswered((a) => a + 1);
    if (isCorrect) setCorrect((c) => c + 1);
    else if (!missedIds.current.includes(item.id)) missedIds.current.push(item.id);
    setByCat((prev) => {
      const b = prev[item.cat] || { c: 0, t: 0 };
      return {
        ...prev,
        [item.cat]: { c: b.c + (isCorrect ? 1 : 0), t: b.t + 1 },
      };
    });
  }

  async function finish(grade: Grade) {
    if (!item || submitting.current) return;
    submitting.current = true;
    const cur = item;
    await onRecord(cur.id, grade);

    let nextIds = ids;
    // requeue a missed item once for immediate re-practice (not in diagnostic)
    if (
      grade === 1 &&
      config.mode !== "diagnostic" &&
      !requeued.current[cur.id]
    ) {
      requeued.current[cur.id] = true;
      const pos = Math.min(idx + 3, ids.length);
      nextIds = ids.slice();
      nextIds.splice(pos, 0, cur.id);
      setIds(nextIds);
    }

    const nextIdx = idx + 1;
    if (nextIdx >= nextIds.length) {
      if (config.mode === "diagnostic") await onDiagnosticDone();
      setDone(true);
    } else {
      setIdx(nextIdx);
      setAnswer(null);
      setTimedOut(false);
    }
    submitting.current = false;
  }

  // keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (done || !item) return;
      if (!answer) {
        let n = -1;
        if (e.key >= "1" && e.key <= "4") n = parseInt(e.key, 10) - 1;
        if (e.key.length === 1) {
          const L = e.key.toLowerCase();
          if (L >= "a" && L <= "d") n = L.charCodeAt(0) - 97;
        }
        if (n < 0) return;
        if (item.type === "completion") {
          if (n < item.choices.length) {
            e.preventDefault();
            choose(null, n);
          }
        } else {
          e.preventDefault();
          choose("ABCD"[n], null);
        }
      } else {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(answer.correct ? 3 : 1);
        } else if (e.key.toLowerCase() === "e" && answer.correct) {
          finish(4);
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer, item, done, ids, idx]);

  // ---- results -------------------------------------------------------------
  if (done) {
    if (config.mode === "diagnostic") {
      const ranked = rankedCategories(snapshot).filter((r) => r.acc !== null);
      const weak = ranked
        .filter((r) => r.acc !== null && r.acc < 0.6)
        .slice(0, 5);
      return (
        <>
          <div className="card">
            <h2>Placement complete</h2>
            <p className="lead">
              Here&apos;s where to focus. Daily sessions will automatically
              weight these areas — and resurface anything missed using spaced
              repetition.
            </p>
            {weak.length ? (
              <>
                <h3 className="mt">Focus areas</h3>
                <div className="mastery-list">
                  {weak.map((r) => (
                    <MasteryRow key={r.key} r={r} />
                  ))}
                </div>
              </>
            ) : (
              <p className="lead">
                Strong across the board — nice. Daily practice will keep it
                sharp and stretch the harder items.
              </p>
            )}
          </div>
          <div className="card center">
            <button className="btn lg" onClick={() => onStartSession("mixed")}>
              Start first session
            </button>
          </div>
        </>
      );
    }

    const acc = answered ? Math.round((correct / answered) * 100) : 0;
    return (
      <>
        <div className="card">
          <div className="result-big">{acc}%</div>
          <div className="result-sub">
            {correct} of {answered} correct this session
          </div>
          {Object.keys(byCat).map((k) => (
            <div className="kv" key={k}>
              <span className="k">{catLabel[k]}</span>
              <span className="v">
                {byCat[k].c}/{byCat[k].t}
              </span>
            </div>
          ))}
          {config.timed && questionTimesRef.current.length > 0 && (
            <>
              <div className="kv">
                <span className="k">Avg. time per question</span>
                <span className="v">
                  {(questionTimesRef.current.reduce((a, b) => a + b, 0) / questionTimesRef.current.length).toFixed(1)}s
                </span>
              </div>
              <div className="kv">
                <span className="k">Timed out</span>
                <span className="v">
                  {questionTimesRef.current.filter((t) => t >= QUESTION_TIME).length} of {answered}
                </span>
              </div>
            </>
          )}
        </div>
        <div className="card center">
          <div className="btn-row" style={{ justifyContent: "center" }}>
            {missedIds.current.length > 0 && (
              <button
                className="btn secondary"
                onClick={() => setShowingMistakes((v) => !v)}
              >
                {showingMistakes ? "Hide mistakes" : `Review mistakes (${missedIds.current.length})`}
              </button>
            )}
            <button className="btn" onClick={() => onStartSession(config.timed ? "timed" : "mixed")}>
              Another session
            </button>
            <button className="btn secondary" onClick={onHome}>
              Home
            </button>
          </div>
        </div>
        {showingMistakes &&
          missedIds.current.map((mid) => {
            const mi = itemById[mid];
            if (!mi) return null;
            const mp = mi.type === "error_id" ? parseErrorId(mi.q) : null;
            return (
              <div className="card mistake-card" key={mid}>
                <div className="cat-label">{catLabel[mi.cat]}</div>
                <div className="stem">
                  {mi.type === "completion"
                    ? (() => {
                        const segs = mi.q.split("____");
                        return (
                          <>
                            {segs[0]}
                            <span className="blank filled">
                              {mi.choices[mi.answer]}
                            </span>
                            {segs[1] || ""}
                          </>
                        );
                      })()
                    : mp!.tokens.map((t, i) =>
                        t.text !== undefined ? (
                          <span key={i}>{t.text}</span>
                        ) : (
                          <span
                            key={i}
                            className="uline"
                            style={
                              t.key === mi.answer
                                ? { borderBottomColor: "var(--bad)" }
                                : undefined
                            }
                          >
                            {t.phrase}
                            <sup>&nbsp;{t.key}</sup>
                          </span>
                        ),
                      )}
                </div>
                <div className="feedback no" style={{ marginTop: 10 }}>
                  <div className="fb-body">
                    {mi.exp}
                    {mi.type === "error_id" && (
                      <div className="correction-line">
                        <span className="was">{mp!.parts[mi.answer]}</span> →{" "}
                        <span className="now">{mi.correction}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
      </>
    );
  }

  if (!item) return null;

  // ---- question ------------------------------------------------------------
  const total = ids.length;
  const pct = Math.round((idx / total) * 100);
  const hint =
    item.type === "completion"
      ? "Choose the option that correctly completes the sentence."
      : "One of the underlined parts is wrong. Tap it.";
  const titleBit = config.mode === "diagnostic" ? "Placement" : config.title;
  const parsed = item.type === "error_id" ? parseErrorId(item.q) : null;

  let stem: React.ReactNode;
  let choices: React.ReactNode;

  if (item.type === "completion") {
    const segs = item.q.split("____");
    stem = (
      <>
        {segs[0]}
        <span className={"blank" + (answer ? " filled" : "")}>
          {answer ? item.choices[item.answer] : " "}
        </span>
        {segs[1] || ""}
      </>
    );
    choices = item.choices.map((ch, i) => {
      let cls = "choice";
      if (answer) {
        cls += " locked";
        if (i === item.answer) cls += " correct";
        else if (i === answer.chosenIdx) cls += " wrong";
        else cls += " dim";
      }
      return (
        <button key={i} className={cls} onClick={() => choose(null, i)}>
          <span className="key">{String.fromCharCode(65 + i)}</span>
          <span>{ch}</span>
        </button>
      );
    });
  } else {
    const parts = parsed!.parts;
    stem = parsed!.tokens.map((t, i) =>
      t.text !== undefined ? (
        <span key={i}>{t.text}</span>
      ) : (
        <span
          key={i}
          className="uline"
          style={
            answer && t.key === item.answer
              ? { borderBottomColor: "var(--bad)" }
              : undefined
          }
          onClick={() => choose(t.key ?? null, null)}
        >
          {t.phrase}
          <sup>&nbsp;{t.key}</sup>
        </span>
      ),
    );
    choices = (["A", "B", "C", "D"] as const).map((k) => {
      let cls = "choice";
      if (answer) {
        cls += " locked";
        if (k === item.answer) cls += " correct";
        else if (k === answer.chosenKey) cls += " wrong";
        else cls += " dim";
      }
      return (
        <button key={k} className={cls} onClick={() => choose(k, null)}>
          <span className="key">{k}</span>
          <span>{parts[k] || ""}</span>
        </button>
      );
    });
  }

  return (
    <>
      <div className="session-head">
        <div className="progress-track">
          <div className="progress-fill" style={{ width: pct + "%" }} />
        </div>
        <span className="session-count">
          {idx + 1} / {total}
        </span>
      </div>
      {config.timed && (
        <div className="timer-wrap">
          <div className="timer-bar">
            <div
              className={
                "timer-fill" +
                (timeLeft <= 5 ? " critical" : timeLeft <= 10 ? " urgent" : "")
              }
              style={{ width: (timeLeft / QUESTION_TIME) * 100 + "%" }}
            />
          </div>
          <span
            className={
              "timer-text" +
              (timeLeft <= 5 ? " critical" : timeLeft <= 10 ? " urgent" : "")
            }
          >
            {Math.ceil(timeLeft)}s
          </span>
        </div>
      )}
      <div className="card">
        <div className="cat-label">
          {catLabel[item.cat]} · {titleBit}
        </div>
        <p className="qtype-hint">{hint}</p>
        <div className="stem">{stem}</div>
        <div className="choices">{choices}</div>
        {answer ? (
          <>
            <div className={"feedback " + (answer.correct ? "ok" : "no")}>
              <div className="fb-head">
                {answer.correct ? "Correct" : timedOut ? "Time\u2019s up!" : "Not quite"}
              </div>
              <div className="fb-body">
                {item.exp}
                {item.type === "error_id" ? (
                  <div className="correction-line">
                    <span className="was">{parsed!.parts[item.answer]}</span>{" "}
                    → <span className="now">{item.correction}</span>
                  </div>
                ) : null}
              </div>
            </div>
            <div className="session-actions">
              <button
                className="btn"
                onClick={() => finish(answer.correct ? 3 : 1)}
              >
                {answer.correct ? "Continue" : "Got it — show again later"}
              </button>
              {answer.correct ? (
                <button className="btn ghost" onClick={() => finish(4)}>
                  Too easy
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
