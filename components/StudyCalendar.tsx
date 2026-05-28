import type { StudyDay } from "./Trainer";

interface Props {
  days: StudyDay[];
}

// Build a 15-week (≈3.5 months) heatmap grid, Mon–Sun columns per week.
export default function StudyCalendar({ days }: Props) {
  const lookup = new Map<string, StudyDay>();
  for (const d of days) lookup.set(d.date, d);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Go back to the Monday of 14 weeks ago
  const start = new Date(today);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 14 * 7);

  const weeks: { date: Date; key: string; count: number }[][] = [];
  const cursor = new Date(start);

  while (cursor <= today) {
    const week: { date: Date; key: string; count: number }[] = [];
    for (let d = 0; d < 7; d++) {
      const key = fmt(cursor);
      const entry = lookup.get(key);
      week.push({
        date: new Date(cursor),
        key,
        count: entry?.answered ?? 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  // intensity levels: 0, 1-4, 5-11, 12-19, 20+
  function level(n: number) {
    if (n === 0) return 0;
    if (n <= 4) return 1;
    if (n <= 11) return 2;
    if (n <= 19) return 3;
    return 4;
  }

  const dayLabels = ["M", "", "W", "", "F", "", ""];

  return (
    <div className="cal-wrap">
      <div className="cal-labels">
        {dayLabels.map((l, i) => (
          <span key={i} className="cal-label">
            {l}
          </span>
        ))}
      </div>
      <div className="cal-grid">
        {weeks.map((week, wi) => (
          <div key={wi} className="cal-col">
            {week.map((cell) => {
              const isFuture = cell.date > today;
              return (
                <div
                  key={cell.key}
                  className={"cal-cell lv-" + (isFuture ? "empty" : level(cell.count))}
                  title={
                    isFuture
                      ? ""
                      : `${cell.key}: ${cell.count} question${cell.count !== 1 ? "s" : ""}`
                  }
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="cal-legend">
        <span className="cal-legend-label">Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <div key={l} className={"cal-cell lv-" + l} />
        ))}
        <span className="cal-legend-label">More</span>
      </div>
    </div>
  );
}

function fmt(d: Date): string {
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return y + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
}
