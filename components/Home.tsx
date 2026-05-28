import {
  dueCount,
  rankedCategories,
  type ProgressSnapshot,
} from "@/lib/session";
import { MasteryRow } from "./MasteryRow";

interface Props {
  snapshot: ProgressSnapshot;
  onStartSession: (mode: string) => void;
  onSkipDiagnostic: () => void;
  onOpenProgress: () => void;
}

export default function Home({
  snapshot,
  onStartSession,
  onSkipDiagnostic,
  onOpenProgress,
}: Props) {
  const due = dueCount(snapshot);

  if (!snapshot.diagnosticDone) {
    return (
      <div className="card hero">
        <span className="pill">Start here</span>
        <h1>Find your weak spots in 2 minutes</h1>
        <p className="lead">
          A quick placement check covers all 16 ITP grammar areas, then the app
          focuses each day on whatever needs the most work.
        </p>
        <div className="btn-row mt">
          <button
            className="btn lg"
            onClick={() => onStartSession("diagnostic")}
          >
            Take the placement check
          </button>
          <button className="btn ghost" onClick={onSkipDiagnostic}>
            Skip &amp; just practice
          </button>
        </div>
      </div>
    );
  }

  const ranked = rankedCategories(snapshot).filter((r) => r.mastery !== null);

  return (
    <>
      <div className="card hero">
        <span className="pill">
          {(snapshot.streak > 0 ? snapshot.streak + "-day streak · " : "") +
            snapshot.totalAnswered +
            " answered"}
        </span>
        <h1>Ready for today&apos;s practice?</h1>
        <p className="lead">
          A focused set mixes review of what she&apos;s missed with new drills
          in her weakest areas.
        </p>
      </div>

      <div className="action-grid">
        <div className="action-tile" onClick={() => onStartSession("mixed")}>
          <div className="t-title">Today&apos;s session</div>
          <div className="t-sub">~12 questions · review + new, targeted</div>
        </div>
        <div className="action-tile" onClick={() => onStartSession("timed")}>
          <div className="t-title">Timed practice</div>
          <div className="t-sub">Simulate exam pace · ~37s per question</div>
        </div>
        <div
          className={"action-tile " + (due ? "" : "disabled")}
          onClick={due ? () => onStartSession("review") : undefined}
        >
          <div className="t-title">
            Review due
            {due ? <span className="badge-count">{due}</span> : null}
          </div>
          <div className="t-sub">
            {due
              ? "Items scheduled by spaced repetition"
              : "Nothing due right now"}
          </div>
        </div>
        <div className="action-tile" onClick={onOpenProgress}>
          <div className="t-title">Progress &amp; weak areas</div>
          <div className="t-sub">See mastery per grammar topic</div>
        </div>
        <div
          className="action-tile"
          onClick={() => onStartSession("diagnostic")}
        >
          <div className="t-title">Re-run placement check</div>
          <div className="t-sub">Re-measure across all topics</div>
        </div>
      </div>

      {ranked.length ? (
        <div className="card mt">
          <h3>Weakest areas</h3>
          <div className="mastery-list">
            {ranked.slice(0, 4).map((r) => (
              <MasteryRow key={r.key} r={r} />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
