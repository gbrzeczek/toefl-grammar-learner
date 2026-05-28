"use server";

import { and, eq } from "drizzle-orm";
import { auth, signOut } from "@/auth";
import { db } from "@/lib/db";
import {
  cards as cardsTable,
  catStats as catStatsTable,
  studyDays as studyDaysTable,
  userState as userStateTable,
} from "@/lib/db/schema";
import { itemById, localDate, type RecordAnswerResult } from "@/lib/session";
import { newCard, review, type Card, type Grade } from "@/lib/fsrs";

async function requireUserId(): Promise<string> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new Error("Not authenticated");
  return id;
}

async function ensureUserState(userId: string) {
  let row = (
    await db
      .select()
      .from(userStateTable)
      .where(eq(userStateTable.userId, userId))
  )[0];
  if (!row) {
    await db.insert(userStateTable).values({ userId }).onConflictDoNothing();
    row = (
      await db
        .select()
        .from(userStateTable)
        .where(eq(userStateTable.userId, userId))
    )[0];
  }
  return row;
}

export async function recordAnswer(
  itemId: string,
  grade: Grade,
): Promise<RecordAnswerResult> {
  const userId = await requireUserId();
  const item = itemById[itemId];
  if (!item) throw new Error("Unknown item: " + itemId);

  const stateRow = await ensureUserState(userId);

  // streak (markStudiedToday)
  const today = localDate();
  let streak = stateRow.streak;
  let lastStudyDate = stateRow.lastStudyDate;
  if (lastStudyDate !== today) {
    const yesterday = localDate(Date.now() - 86400000);
    streak = lastStudyDate === yesterday ? streak + 1 : 1;
    lastStudyDate = today;
  }

  // load or create the FSRS card, then apply the grade (server-authoritative)
  const existing = (
    await db
      .select()
      .from(cardsTable)
      .where(and(eq(cardsTable.userId, userId), eq(cardsTable.itemId, itemId)))
  )[0];
  const card: Card = existing
    ? {
        id: itemId,
        state: existing.state as Card["state"],
        stability: existing.stability,
        difficulty: existing.difficulty,
        due: existing.due,
        lastReview: existing.lastReview,
        reps: existing.reps,
        lapses: existing.lapses,
        correct: existing.correct,
        total: existing.total,
      }
    : newCard(itemId);

  review(card, grade, Date.now());

  const cardValues = {
    state: card.state,
    stability: card.stability,
    difficulty: card.difficulty,
    due: card.due,
    lastReview: card.lastReview,
    reps: card.reps,
    lapses: card.lapses,
    correct: card.correct,
    total: card.total,
  };
  await db
    .insert(cardsTable)
    .values({ userId, itemId, ...cardValues })
    .onConflictDoUpdate({
      target: [cardsTable.userId, cardsTable.itemId],
      set: cardValues,
    });

  // category stats
  const correct = grade >= 2;
  const catRow = (
    await db
      .select()
      .from(catStatsTable)
      .where(
        and(
          eq(catStatsTable.userId, userId),
          eq(catStatsTable.catKey, item.cat),
        ),
      )
  )[0];
  const catStat = {
    correct: (catRow?.correct ?? 0) + (correct ? 1 : 0),
    total: (catRow?.total ?? 0) + 1,
  };
  await db
    .insert(catStatsTable)
    .values({ userId, catKey: item.cat, ...catStat })
    .onConflictDoUpdate({
      target: [catStatsTable.userId, catStatsTable.catKey],
      set: catStat,
    });

  // daily study log
  const existingDay = (
    await db
      .select()
      .from(studyDaysTable)
      .where(
        and(
          eq(studyDaysTable.userId, userId),
          eq(studyDaysTable.date, today),
        ),
      )
  )[0];
  const dayAnswered = (existingDay?.answered ?? 0) + 1;
  const dayCorrect = (existingDay?.correct ?? 0) + (correct ? 1 : 0);
  await db
    .insert(studyDaysTable)
    .values({ userId, date: today, answered: dayAnswered, correct: dayCorrect })
    .onConflictDoUpdate({
      target: [studyDaysTable.userId, studyDaysTable.date],
      set: { answered: dayAnswered, correct: dayCorrect },
    });

  // global state
  const totalAnswered = stateRow.totalAnswered + 1;
  const totalCorrect = stateRow.totalCorrect + (correct ? 1 : 0);
  await db
    .update(userStateTable)
    .set({ streak, lastStudyDate, totalAnswered, totalCorrect })
    .where(eq(userStateTable.userId, userId));

  return {
    card,
    catKey: item.cat,
    catStat,
    streak,
    lastStudyDate,
    totalAnswered,
    totalCorrect,
  };
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/signin" });
}

export async function markDiagnosticDone(): Promise<void> {
  const userId = await requireUserId();
  await db
    .insert(userStateTable)
    .values({ userId, diagnosticDone: true })
    .onConflictDoUpdate({
      target: userStateTable.userId,
      set: { diagnosticDone: true },
    });
}

export async function resetProgress(): Promise<void> {
  const userId = await requireUserId();
  await db.delete(cardsTable).where(eq(cardsTable.userId, userId));
  await db.delete(catStatsTable).where(eq(catStatsTable.userId, userId));
  await db.delete(studyDaysTable).where(eq(studyDaysTable.userId, userId));
  await db
    .update(userStateTable)
    .set({
      diagnosticDone: false,
      streak: 0,
      lastStudyDate: null,
      totalAnswered: 0,
      totalCorrect: 0,
    })
    .where(eq(userStateTable.userId, userId));
}
