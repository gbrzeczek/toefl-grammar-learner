"use client";

import { useState } from "react";
import Home from "./Home";
import Progress from "./Progress";
import Session from "./Session";
import {
  buildCategory,
  buildDiagnostic,
  buildSession,
  catLabel,
  dueCount,
  freshSnapshot,
  type ProgressSnapshot,
} from "@/lib/session";
import type { Grade } from "@/lib/fsrs";
import {
  markDiagnosticDone,
  recordAnswer as recordAnswerAction,
  resetProgress,
  signOutAction,
} from "@/app/actions";

type View = "home" | "progress" | "session" | "empty";

interface SessionConfig {
  ids: string[];
  mode: string;
  title: string;
}

interface Props {
  initialSnapshot: ProgressSnapshot;
  user: { name: string | null; image: string | null };
}

export default function Trainer({ initialSnapshot, user }: Props) {
  const [snapshot, setSnapshot] = useState<ProgressSnapshot>(initialSnapshot);
  const [view, setView] = useState<View>("home");
  const [session, setSession] = useState<SessionConfig | null>(null);
  const [sessionNum, setSessionNum] = useState(0);

  const due = dueCount(snapshot);

  function startSession(mode: string) {
    let ids: string[];
    let title = "";
    if (mode === "diagnostic") {
      ids = buildDiagnostic();
      title = "Placement check";
    } else if (mode === "review") {
      ids = buildSession(snapshot, "review");
      title = "Review";
    } else if (mode.startsWith("cat:")) {
      const key = mode.slice(4);
      ids = buildCategory(key);
      title = catLabel[key];
    } else {
      ids = buildSession(snapshot, "mixed");
      title = "Practice";
    }
    if (!ids.length) {
      setView("empty");
      return;
    }
    setSession({ ids, mode, title });
    setSessionNum((n) => n + 1);
    setView("session");
  }

  async function handleRecord(itemId: string, grade: Grade) {
    const res = await recordAnswerAction(itemId, grade);
    setSnapshot((prev) => ({
      ...prev,
      cards: { ...prev.cards, [itemId]: res.card },
      catStats: { ...prev.catStats, [res.catKey]: res.catStat },
      streak: res.streak,
      lastStudyDate: res.lastStudyDate,
      totalAnswered: res.totalAnswered,
      totalCorrect: res.totalCorrect,
    }));
  }

  async function handleDiagnosticDone() {
    await markDiagnosticDone();
    setSnapshot((prev) => ({ ...prev, diagnosticDone: true }));
  }

  async function skipDiagnostic() {
    await markDiagnosticDone();
    setSnapshot((prev) => ({ ...prev, diagnosticDone: true }));
    setView("home");
  }

  async function handleReset() {
    if (!window.confirm("Erase all saved progress on this account?")) return;
    await resetProgress();
    setSnapshot(freshSnapshot());
    setView("home");
  }

  function goHome() {
    setSession(null);
    setView("home");
  }

  return (
    <div id="app">
      <header id="topbar">
        <div className="brand" onClick={goHome}>
          <span className="brand-mark">ITP</span>
          <span className="brand-name">Grammar Trainer</span>
        </div>
        <div className="topbar-right">
          <div className="topbar-stats">
            <div className="stat" title="Items due for review now">
              <span className="stat-num">{due}</span>
              <span className="stat-label">due</span>
            </div>
            <div className="stat" title="Day streak">
              <span className="stat-num">{snapshot.streak}</span>
              <span className="stat-label">streak</span>
            </div>
          </div>
          <div className="user-menu">
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="user-avatar"
                src={user.image}
                alt={user.name ?? "account"}
              />
            ) : null}
            <form action={signOutAction}>
              <button className="signout-btn" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main id="view">
        {view === "home" && (
          <Home
            snapshot={snapshot}
            onStartSession={startSession}
            onSkipDiagnostic={skipDiagnostic}
            onOpenProgress={() => setView("progress")}
          />
        )}
        {view === "progress" && (
          <Progress
            snapshot={snapshot}
            onStartCategory={(k) => startSession("cat:" + k)}
            onBackHome={goHome}
            onReset={handleReset}
          />
        )}
        {view === "session" && session && (
          <Session
            key={sessionNum}
            config={session}
            snapshot={snapshot}
            onRecord={handleRecord}
            onDiagnosticDone={handleDiagnosticDone}
            onStartSession={startSession}
            onHome={goHome}
          />
        )}
        {view === "empty" && (
          <div className="card empty">
            <div className="big">✓</div>
            <p>Nothing to practise here right now.</p>
            <button className="btn" onClick={goHome}>
              Back to home
            </button>
          </div>
        )}
      </main>

      <footer id="footer">
        <span>
          Spaced-repetition grammar trainer · your progress is saved to your
          account
        </span>
      </footer>
    </div>
  );
}
