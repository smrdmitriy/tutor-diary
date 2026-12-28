import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { day, add, min, type DB, type Lesson } from "./model";
export const standard = "Europe/Samara";
export function convert<T extends { date: string; time: string }>(
  row: T,
  from: string,
  to: string,
): T {
  if (from === to) return row;
  const instant = fromZonedTime(row.date + "T" + row.time, from);
  const [date, time] = formatInTimeZone(instant, to, "yyyy-MM-dd HH:mm").split(
    " ",
  );
  return { ...row, date, time };
}
export const zone = (db: DB) => db.prefs?.zone || standard;
export const local = (db: DB, m: Lesson) => convert(m, standard, zone(db));
export function visible(db: DB, date: string) {
  return [-1, 0, 1]
    .flatMap((n) => day(db, add(date, n)))
    .map((m) => ({ raw: m, m: local(db, m) }))
    .filter((x) => x.m.date === date)
    .sort((a, b) => a.m.time.localeCompare(b.m.time));
}
export const keyOf = (m: Lesson) => m.series + ":" + m.n + ":" + m.status;
export function counted(db: DB) {
  const ignored = new Set(db.prefs?.ignored);
  return db.marks
    .filter((m) => m.status && !ignored.has(keyOf(m)))
    .map((m) => local(db, m))
    .filter((m) => m.date >= (db.prefs?.start || min));
}
