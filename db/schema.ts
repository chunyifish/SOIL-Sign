import {
  sqliteTable,
  text,
  integer,
  primaryKey,
} from "drizzle-orm/sqlite-core";
export const owner = sqliteTable("owner", {
  id: integer().primaryKey(),
  uid: text().notNull(),
});
export const courses = sqliteTable("courses", {
  id: text().primaryKey(),
  name: text().notNull(),
  roster: text().notNull(),
});
export const rounds = sqliteTable("rounds", {
  id: text().primaryKey(),
  course: text().notNull(),
  roster: text().notNull(),
  start: integer().notNull(),
  end: integer().notNull(),
  secret: text().notNull(),
  lateAt: integer("late_at"),
  allowOpen: integer("allow_open").notNull().default(0),
});
export const marks = sqliteTable(
  "marks",
  {
    sid: text().notNull(),
    num: text().notNull(),
    status: text().notNull(),
    time: integer().notNull(),
    note: text().notNull(),
    name: text("name"),
  },
  (t) => [primaryKey({ columns: [t.sid, t.num] })],
);
