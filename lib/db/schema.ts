import {
  integer,
  real,
  sqliteTable,
  text,
  primaryKey,
} from "drizzle-orm/sqlite-core";
import type { AdapterAccountType } from "next-auth/adapters";

// ---- Auth.js adapter tables ------------------------------------------------
export const users = sqliteTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: integer("emailVerified", { mode: "timestamp_ms" }),
  image: text("image"),
});

export const accounts = sqliteTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({
      columns: [account.provider, account.providerAccountId],
    }),
  ],
);

export const sessions = sqliteTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: integer("expires", { mode: "timestamp_ms" }).notNull(),
});

export const verificationTokens = sqliteTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: integer("expires", { mode: "timestamp_ms" }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })],
);

// ---- App tables ------------------------------------------------------------
// Per-user FSRS card state (mirrors fsrs.ts newCard()).
export const cards = sqliteTable(
  "cards",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: text("itemId").notNull(),
    state: text("state").notNull(),
    stability: real("stability").notNull(),
    difficulty: real("difficulty").notNull(),
    due: integer("due").notNull(),
    lastReview: integer("lastReview").notNull(),
    reps: integer("reps").notNull(),
    lapses: integer("lapses").notNull(),
    correct: integer("correct").notNull(),
    total: integer("total").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

// Per-user, per-category running accuracy.
export const catStats = sqliteTable(
  "cat_stats",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    catKey: text("catKey").notNull(),
    correct: integer("correct").notNull().default(0),
    total: integer("total").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.catKey] })],
);

// Per-user daily study counts (one row per user per day).
export const studyDays = sqliteTable(
  "study_days",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD
    answered: integer("answered").notNull().default(0),
    correct: integer("correct").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] })],
);

// Per-user global progress (one row per user).
export const userState = sqliteTable("user_state", {
  userId: text("userId")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  diagnosticDone: integer("diagnosticDone", { mode: "boolean" })
    .notNull()
    .default(false),
  streak: integer("streak").notNull().default(0),
  lastStudyDate: text("lastStudyDate"),
  totalAnswered: integer("totalAnswered").notNull().default(0),
  totalCorrect: integer("totalCorrect").notNull().default(0),
});
