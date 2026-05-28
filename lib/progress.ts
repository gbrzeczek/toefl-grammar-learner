import { eq } from "drizzle-orm";
import { db } from "./db";
import {
  cards as cardsTable,
  catStats as catStatsTable,
  studyDays as studyDaysTable,
  userState as userStateTable,
} from "./db/schema";
import { freshSnapshot, type ProgressSnapshot } from "./session";
import type { Card } from "./fsrs";

export interface StudyDay {
  date: string;
  answered: number;
  correct: number;
}

// Loads a user's full progress snapshot from the DB (server-only).
export async function loadSnapshot(userId: string): Promise<ProgressSnapshot> {
  const [cardRows, catRows, stateRows] = await Promise.all([
    db.select().from(cardsTable).where(eq(cardsTable.userId, userId)),
    db.select().from(catStatsTable).where(eq(catStatsTable.userId, userId)),
    db.select().from(userStateTable).where(eq(userStateTable.userId, userId)),
  ]);

  const snap = freshSnapshot();
  for (const row of cardRows) {
    snap.cards[row.itemId] = {
      id: row.itemId,
      state: row.state as Card["state"],
      stability: row.stability,
      difficulty: row.difficulty,
      due: row.due,
      lastReview: row.lastReview,
      reps: row.reps,
      lapses: row.lapses,
      correct: row.correct,
      total: row.total,
    };
  }
  for (const row of catRows) {
    snap.catStats[row.catKey] = { correct: row.correct, total: row.total };
  }
  const st = stateRows[0];
  if (st) {
    snap.diagnosticDone = st.diagnosticDone;
    snap.streak = st.streak;
    snap.lastStudyDate = st.lastStudyDate;
    snap.totalAnswered = st.totalAnswered;
    snap.totalCorrect = st.totalCorrect;
  }
  return snap;
}

export async function loadStudyDays(userId: string): Promise<StudyDay[]> {
  const rows = await db
    .select()
    .from(studyDaysTable)
    .where(eq(studyDaysTable.userId, userId));
  return rows.map((r) => ({
    date: r.date,
    answered: r.answered,
    correct: r.correct,
  }));
}
