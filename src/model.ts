export const teachers = ["Педагог", "Коллега"] as const;
export type Teacher = string;
export const add = (date: string, n: number) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export const diff = (a: string, b: string) =>
  (Date.parse(a) - Date.parse(b)) / 86400000;
export const today = (timeZone = "Europe/Samara") =>
  new Date().toLocaleDateString("sv-SE", { timeZone });
export const monday = (date: string) =>
  add(date, -((new Date(date).getUTCDay() + 6) % 7));
export const uid = () => crypto.randomUUID();
export type Student = { id: string; name: string; archived: boolean };
export type Slot = {
  teacher: Teacher;
  student: string;
  name: string;
  date: string;
  time: string;
  duration: number;
  note: string;
};
export type Version = Slot & {
  series: string;
  n: number;
  weekly: boolean;
  stop: boolean;
};
export type Lesson = Version & { status: 0 | 1 | 2 };
export type DB = {
  revision: number;
  teachers?: string[];
  colors?: Record<string, string>;
  admin?: boolean;
  prefs?: {
    color?: string;
    zone?: string;
    avatar?: string;
    start?: string;
    ignored?: string[];
  };
  students: Student[];
  versions: Version[];
  marks: Lesson[];
};
export const empty = (): DB => ({
  revision: 0,
  students: [],
  versions: [],
  marks: [],
});
export const same = (a: Version, b: Version) =>
  a.series === b.series && a.n === b.n;
// Номер занятия стабилен при переносе. Последняя подходящая версия задаёт расписание.
export function day(db: DB, date: string) {
  const rows = db.marks.filter((m) => m.date === date);
  db.versions.forEach((v, i) => {
    const delta = diff(date, v.date);
    if (v.stop || delta < 0 || delta % 7 || (!v.weekly && delta)) return;
    const n = v.n + delta / 7;
    if (db.versions.slice(i + 1).some((w) => w.series === v.series && w.n <= n))
      return;
    const row = { ...v, date, n, status: 0 as const };
    if (!db.marks.some((m) => same(m, row))) rows.push(row);
  });
  return rows.sort((a, b) => a.time.localeCompare(b.time));
}
export function mark(db: DB, row: Lesson, status: Lesson["status"]) {
  return {
    ...db,
    marks: [...db.marks.filter((m) => !same(m, row)), { ...row, status }],
  };
}
export function change(db: DB, v: Version, scope: string, old?: Lesson) {
  if (!Number.isFinite(Date.parse(v.date)) || !v.name.trim())
    throw Error("Проверьте фамилию и дату");
  let next = {
    ...db,
    students: db.students.map((s) =>
      s.id === v.student ? { ...s, archived: false } : s,
    ),
  };
  if (!next.students.some((s) => s.id === v.student))
    next.students.push({ id: v.student, name: v.name, archived: false });
  if (scope === "one") return mark(next, { ...v, status: 0 }, old?.status ?? 0);
  if (old && scope === "stop") {
    // Оставляем уже отмеченные занятия и завершаем шаблон.
    return {
      ...next,
      marks: next.marks.filter(
        (m) => m.series !== old.series || m.n < old.n || m.status !== 0,
      ),
      versions: [...db.versions, { ...old, stop: true }],
    };
  }

  if (old?.status === 1) {
    if (!old.weekly)
      throw Error("Параметры проведённого занятия сохранены в истории");
    v = { ...v, n: v.n + 1, date: add(v.date, 7) };
  }
  next.marks = next.marks.filter(
    (m) =>
      m.series !== v.series ||
      m.n < v.n ||
      m.status === 1 ||
      (m.status === 2 && m.n !== v.n),
  );
  return { ...next, versions: [...db.versions, v] };
}
export function overlap(db: DB, v: Version) {
  const start = (x: Version) => Date.parse(x.date + "T" + x.time + "Z") / 60000;
  const hits = (x: Version, y: Version) =>
    start(x) < start(y) + y.duration && start(y) < start(x) + x.duration;
  const dates = new Set([
    v.date,
    ...db.versions.map((x) => x.date),
    ...db.marks.map((x) => x.date),
  ]);
  for (const d of dates) {
    const offset = v.weekly ? Math.max(0, Math.floor(diff(d, v.date) / 7)) : 0;
    for (const k of v.weekly ? [offset, offset + 1] : [0]) {
      const x = { ...v, date: add(v.date, k * 7), n: v.n + k };
      for (const delta of [-1, 0, 1])
        if (
          day(db, add(x.date, delta)).some(
            (y) =>
              y.status !== 2 &&
              y.teacher === x.teacher &&
              !same(x, y) &&
              hits(x, y),
          )
        )
          return true;
    }
  }
  return false;
}
export function seed() {
  let db = empty();
  db.teachers = [...teachers];
  db.colors = { [teachers[1]]: "rose" };
  const date = today();
  [
    "Соколова Алиса",
    "Орлов Матвей",
    "Лебедева Вера",
    "Волков Иван",
    "Котова Ева",
    "Громов Павел",
    "Попова София",
    "Смирнов Артём",
  ].forEach((name, i) => {
    const student = uid();
    db = change(
      db,
      {
        name,
        student,
        teacher: teachers[i % 2],
        date: add(date, [0, 0, 1, 2, 3, 4, 4, 5][i]),
        time: [
          "10:00",
          "14:30",
          "16:00",
          "15:00",
          "17:30",
          "11:00",
          "13:00",
          "12:00",
        ][i],
        duration: 60,
        note: "",
        series: uid(),
        n: 0,
        weekly: true,
        stop: false,
      },
      "all",
    );
  });
  return mark(db, day(db, date)[0], 1);
}
