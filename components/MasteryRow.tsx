import { masteryClass, type RankedCategory } from "@/lib/session";

export function MasteryRow({ r }: { r: RankedCategory }) {
  const pct = r.mastery === null ? null : Math.round(r.mastery * 100);
  const cls = masteryClass(r.mastery);
  return (
    <div className="mastery-row">
      <span className="mastery-name">
        {r.label}
        {r.mastery !== null && r.mastery < 0.5 ? (
          <span className="tag-weak">focus</span>
        ) : null}
      </span>
      <span className="mastery-pct">{pct === null ? "—" : pct + "%"}</span>
      <div className="mastery-track">
        <div
          className={"mastery-fill " + cls}
          style={{ width: (pct === null ? 0 : pct) + "%" }}
        />
      </div>
    </div>
  );
}
