import { rankedCategories, type ProgressSnapshot } from "@/lib/session";
import { ITEMS } from "@/lib/content";
import { MasteryRow } from "./MasteryRow";
import StudyCalendar from "./StudyCalendar";
import type { StudyDay } from "./Trainer";

interface Props {
  snapshot: ProgressSnapshot;
  studyDays: StudyDay[];
  onStartCategory: (key: string) => void;
  onBackHome: () => void;
  onReset: () => void;
}

export default function Progress({
  snapshot,
  studyDays,
  onStartCategory,
  onBackHome,
  onReset,
}: Props) {
  const ranked = rankedCategories(snapshot);
  const overall = snapshot.totalAnswered
    ? Math.round((snapshot.totalCorrect / snapshot.totalAnswered) * 100) + "%"
    : "—";

  return (
    <>
      <div className="card">
        <h2>Progress</h2>
        <div className="kv">
          <span className="k">Questions answered</span>
          <span className="v">{snapshot.totalAnswered}</span>
        </div>
        <div className="kv">
          <span className="k">Overall accuracy</span>
          <span className="v">{overall}</span>
        </div>
        <div className="kv">
          <span className="k">Items in review schedule</span>
          <span className="v">
            {Object.keys(snapshot.cards).length} / {ITEMS.length}
          </span>
        </div>
        <div className="kv">
          <span className="k">Day streak</span>
          <span className="v">{snapshot.streak}</span>
        </div>
      </div>

      <div className="card">
        <h3>Study history</h3>
        <StudyCalendar days={studyDays} />
      </div>

      <div className="card">
        <h3>By topic — tap to drill</h3>
        <div className="mastery-list">
          {ranked.map((r) => (
            <div
              key={r.key}
              className="cat-drill"
              onClick={() => onStartCategory(r.key)}
            >
              <MasteryRow r={r} />
            </div>
          ))}
        </div>
        <p className="small muted mt">
          Tap any topic to practise just that area.
        </p>
      </div>

      <div className="card center">
        <button className="btn secondary" onClick={onBackHome}>
          Back to home
        </button>{" "}
        <button className="btn ghost" onClick={onReset}>
          Reset all progress
        </button>
      </div>
    </>
  );
}
