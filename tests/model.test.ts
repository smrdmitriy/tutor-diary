import { expect, test } from "vitest";
import {
  monday,
  add,
  change,
  day,
  mark,
  empty,
  overlap,
  type Version,
} from "../src/model";
const min = "2027-01-01";
test("Неделя начинается в понедельник", () => {
  expect(monday(min)).toBe("2026-12-28");
  expect(monday("2027-01-03")).toBe("2026-12-28");
  expect(monday("2027-01-04")).toBe("2027-01-04");
});
const v: Version = {
  series: "s",
  student: "p",
  date: min,
  time: "15:00",
  teacher: "Анна",
  name: "Тест",
  note: "",
  duration: 60,
  weekly: true,
  n: 0,
  stop: false,
};
const db = change(empty(), v, "all");
test("Повторения, начало учёта и разовое занятие", () => {
  expect(() => change(db, { ...v, date: add(min, -1) }, "all")).not.toThrow();
  expect(day(db, add(min, 700))[0].time).toBe("15:00");
  expect(
    day(change(empty(), { ...v, weekly: false }, "all"), add(min, 7)),
  ).toHaveLength(0);
  expect(overlap(db, { ...v, series: "b", time: "15:45" })).toBe(true);
  expect(overlap(db, { ...v, series: "b", teacher: "Дмитрий" })).toBe(false);
});
test("История, версии и отмена", () => {
  const first = day(db, min)[0],
    second = day(db, add(min, 7))[0];
  const next = change(
    mark(db, first, 1),
    { ...second, time: "17:30" },
    "all",
    second,
  );
  expect(day(next, min)).toEqual([{ ...first, status: 1 }]);
  expect(day(next, add(min, 14))[0].time).toBe("17:30");
  const canceled = mark(next, day(next, second.date)[0], 2);
  expect(day(canceled, second.date)).toHaveLength(1);
  expect(day(canceled, add(min, 14))[0].status).toBe(0);
  expect(
    day(change(canceled, second, "stop", second), add(min, 14)),
  ).toHaveLength(0);
});
test("Перенос без дубля", () => {
  const first = day(db, min)[0],
    date = add(min, 1);
  const moved = change(db, { ...first, date }, "one", first);
  expect(day(moved, min)).toHaveLength(0);
  expect(day(moved, date)).toHaveLength(1);
  expect(day(moved, add(min, 7))).toHaveLength(1);
});
test("Возврат к плану не закрепляет старое время после смены серии", () => {
  const first = day(db, min)[0],
    second = day(db, add(min, 7))[0];
  const reset = mark(mark(db, second, 2), second, 0);
  const next = change(reset, { ...first, time: "18:00" }, "all", first);
  expect(day(next, second.date)[0].time).toBe("18:00");
  expect(day(change(reset, first, "stop", first), second.date)).toEqual([]);
});
