import { tint } from "./colors";
import { Preferences } from "./Preferences";
import { zone, standard, local, visible, convert, counted } from "./local";
import writeXlsxFile from "write-excel-file/browser";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  Users,
  ChartColumn,
  Settings,
  Plus,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Pencil,
  LogOut,
  Download,
} from "lucide-react";
import { motion } from "framer-motion";
import { api, demo, read, write } from "./store";
import {
  add,
  min,
  today,
  clamp,
  empty,
  change,
  mark,
  uid,
  overlap,
  type Teacher,
  type Lesson,
  type DB,
  type Version,
} from "./model";
const pages = ["Дневник", "Ученики", "Статистика", "Настройки"],
  views = ["День", "Неделя", "Месяц"],
  statuses = ["Запланировано", "Проведено", "Отменено"];
const fmt = (
  date: string,
  options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    weekday: "short",
  },
) => new Date(date + "T12:00").toLocaleDateString("ru", options);
function month(date: string, step: number) {
  const d = new Date(date.slice(0, 7) + "-01");
  d.setUTCMonth(d.getUTCMonth() + step);
  return d.toISOString().slice(0, 10);
}
const synced = demo ? "Демо · сохранено на устройстве" : "Синхронизировано";
type Edit = { row?: Lesson; date: string; base: DB };
export default function Diary({
  user,
  exit,
  toggle,
}: {
  user: Teacher;
  exit: () => void;
  toggle: ReactNode;
}) {
  const [db, set] = useState(empty),
    [state, report] = useState("Загрузка…"),
    [page, nav] = useState(0),
    [view, period] = useState(1),
    [date, jump] = useState(clamp(today())),
    [filter, select] = useState(""),
    [edit, open] = useState<Edit>(),
    [busy, wait] = useState(false);
  const ready = useRef(false),
    writing = useRef(false),
    connected = useRef(demo);
  function accept(data: DB) {
    set((old) =>
      ready.current && old.revision >= data.revision && old.students.length
        ? old
        : data,
    );
    ready.current = true;
  }
  useEffect(() => {
    let alive = true;
    async function refresh() {
      if (!navigator.onLine && !demo) return report("Нет подключения");
      try {
        const data = await read();
        if (!alive) return;
        if (!ready.current) jump(clamp(today(zone(data))));
        accept(data);
        select((old) => (data.teachers?.includes(old) ? old : ""));
        if (!writing.current)
          report(connected.current ? synced : "Подключение…");
      } catch (err) {
        if (alive && err instanceof Error && err.message === "access_revoked") {
          set(empty());
          open(undefined);
          void api?.auth.signOut({ scope: "local" });
        } else if (alive) report("Ошибка загрузки");
      }
    }
    const channel = api
      ?.channel("diary")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "diary_revision" },
        refresh,
      )
      .subscribe((s) => {
        connected.current = s === "SUBSCRIBED";
        if (connected.current) void refresh();
        else report("Нет подключения");
      });
    void refresh();
    const timer = setInterval(refresh, 30000);
    const events = ["storage", "online", "offline", "focus"];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => {
      alive = false;
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, refresh));
      if (channel) void api!.removeChannel(channel);
    };
  }, []);
  async function save(next: DB, base = db) {
    if (writing.current) return;
    if (!navigator.onLine && !demo) {
      report("Нет подключения");
      return alert("Нет подключения. Изменения не сохранены.");
    }
    writing.current = true;
    wait(true);
    report("Сохранение…");
    try {
      accept(await write(base, next));
      open(undefined);
      report(connected.current ? synced : "Подключение…");
    } catch (e) {
      report("Ошибка сохранения");
      if (e instanceof Error && e.message.includes("conflict")) {
        open(undefined);
        alert(
          "Данные изменились на другом устройстве. Проверьте расписание и повторите изменение.",
        );
        try {
          accept(await read());
        } catch {}
      } else
        alert("Ошибка сохранения. Проверьте подключение и повторите попытку.");
    } finally {
      writing.current = false;
      wait(false);
    }
  }
  const first = view === 2 ? month(date, 0) : date;
  const last =
    view === 2 ? add(month(date, 1), -1) : view === 1 ? add(first, 6) : date;
  const days = [];
  if (view === 2)
    for (let i = 0; i < (new Date(first).getUTCDay() + 6) % 7; i++)
      days.push("blank" + i);
  for (let d = first; d <= last; d = add(d, 1)) days.push(d);
  const teachers = db.teachers ?? [user];
  const done = counted(db).filter((m) => m.status === 1);
  const shift = (n: number) =>
    jump(clamp(view === 2 ? month(date, n) : add(date, n * (view ? 7 : 1))));
  return (
    <main className="app">
      <header>
        {db.prefs?.avatar ? (
          <img src={db.prefs.avatar} className="avatar" alt="Аватар" />
        ) : (
          <img src="./logo.png" width="64" alt="Логотип" />
        )}
        <div className="grow">
          <h1>Дневник репетитора</h1>
          <small>
            {user} · <span role="status">{state}</span>
          </small>
        </div>
        {toggle}
      </header>
      <nav className="glass">
        {[CalendarDays, Users, ChartColumn, Settings].map((Icon, i) => (
          <button key={i} aria-pressed={page === i} onClick={() => nav(i)}>
            <Icon />
            {pages[i]}
          </button>
        ))}
      </nav>
      {page === 0 && (
        <>
          <div className="stats">
            {["Всего", ...teachers].map((t, i) => (
              <div
                className={i ? "glass tinted" : "glass"}
                style={i ? { backgroundColor: tint(db, t, user) } : undefined}
                key={i + ":" + t}
              >
                {t}
                <strong>
                  {i ? done.filter((m) => m.teacher === t).length : done.length}
                </strong>
                <small>Проведено</small>
              </div>
            ))}
          </div>
          <div className="bar">
            <div className="flex items-center gap-1">
              <button
                aria-label="Назад"
                disabled={first <= min}
                onClick={() => shift(-1)}
              >
                <ChevronLeft />
              </button>
              <b>
                {view === 2
                  ? fmt(date, { month: "long", year: "numeric" })
                  : view === 1
                    ? fmt(clamp(first), { day: "numeric", month: "short" }) +
                      " — " +
                      fmt(last, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : fmt(date, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
              </b>
              <button aria-label="Вперёд" onClick={() => shift(1)}>
                <ChevronRight />
              </button>
            </div>
            <button onClick={() => jump(clamp(today(zone(db))))}>
              Сегодня
            </button>
            <select
              aria-label="Период"
              value={view}
              onChange={(e) => period(+e.target.value)}
            >
              {views.map((v, i) => (
                <option value={i} key={i}>
                  {v}
                </option>
              ))}
            </select>
            <TeacherFilter
              teachers={db.teachers ?? []}
              value={filter}
              select={select}
            />
            <button
              className="primary grow"
              disabled={!ready.current}
              onClick={() => open({ date, base: db })}
            >
              <Plus />
              Добавить занятие
            </button>
          </div>
          <div className={"calendar view" + view}>
            {days.map((d) =>
              d.startsWith("blank") ? (
                <div className="blank" key={d} />
              ) : (
                <section
                  key={d}
                  className={
                    "glass day " + (today(zone(db)) === d ? "today" : "")
                  }
                >
                  <div className="bar">
                    <b>{fmt(d)}</b>
                    <button
                      aria-label={"Добавить " + d}
                      disabled={!ready.current}
                      onClick={() => open({ date: d, base: db })}
                    >
                      <Plus />
                    </button>
                  </div>
                  {visible(db, d)
                    .filter(({ m }) => !filter || m.teacher === filter)
                    .map(({ raw, m }) => (
                      <article
                        key={m.series + m.n}
                        className="tinted"
                        style={{ backgroundColor: tint(db, m.teacher, user) }}
                      >
                        <b>{m.time}</b> · {m.duration} мин
                        <h3>{m.name}</h3>
                        {m.teacher}
                        <small className="block">{statuses[m.status]}</small>
                        {m.note && <p>{m.note}</p>}
                        {m.teacher === user && (
                          <div className="actions">
                            {[Check, X, Pencil].map((Icon, i) => (
                              <button
                                disabled={busy}
                                key={i}
                                aria-label={
                                  i === 2 ? "Редактировать" : statuses[i + 1]
                                }
                                aria-pressed={
                                  i === 2 ? undefined : m.status === i + 1
                                }
                                onClick={() =>
                                  i === 2
                                    ? open({ row: m, date: d, base: db })
                                    : save(
                                        mark(
                                          db,
                                          raw,
                                          m.status === i + 1
                                            ? 0
                                            : i === 0
                                              ? 1
                                              : 2,
                                        ),
                                      )
                                }
                              >
                                <Icon />
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                </section>
              ),
            )}
          </div>
        </>
      )}
      {page === 1 && <Students db={db} save={save} />}
      {page === 2 && <Stats db={db} />}
      {page === 3 && (
        <section className="glass panel">
          <h2>Настройки</h2>
          <p>
            {user}
            {db.admin ? " · Администратор" : ""}
          </p>
          <Preferences db={db} save={save} />
          <div className="bar">Светлая / тёмная тема {toggle}</div>
          {demo && <p>Деморежим. Не вводите реальные данные учеников.</p>}
          <button onClick={exit}>
            <LogOut />
            Выйти
          </button>
        </section>
      )}
      {edit && (
        <Editor
          {...edit}
          user={user}
          busy={busy}
          close={() => open(undefined)}
          save={save}
        />
      )}
    </main>
  );
}
function TeacherFilter({
  teachers,
  value,
  select,
}: {
  teachers: string[];
  value: string;
  select: (x: string) => void;
}) {
  return (
    <select
      aria-label="Фильтр преподавателей"
      value={value}
      onChange={(e) => select(e.target.value)}
    >
      <option value="">Все преподаватели</option>
      {teachers.map((t) => (
        <option key={t}>{t}</option>
      ))}
    </select>
  );
}
type Save = (next: DB, base?: DB) => void;
function Editor({
  base,
  row,
  date,
  user,
  save,
  busy,
  close,
}: Edit & { user: Teacher; save: Save; busy: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const students = base.students.filter(
    (s) => !s.archived || s.id === row?.student,
  );
  const fixed = row?.status === 1;
  return (
    <dialog ref={dialog} onCancel={close}>
      <motion.form
        initial={{ y: 30 }}
        animate={{ y: 0 }}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget),
            get = (n: string) => String(data.get(n) ?? "").trim();
          const student = get("student");
          const name = students.find((s) => s.id === student)?.name;
          if (!name)
            return alert("Сначала добавьте ученика в разделе «Ученики»");
          const v: Version = {
            series: row?.series ?? uid(),
            n: row?.n ?? 0,
            name,
            student,
            ...convert(
              { date: get("date"), time: get("time") },
              zone(base),
              standard,
            ),
            teacher: user,

            duration: +get("duration"),
            note: get("note"),
            weekly: row?.weekly ?? data.has("weekly"),
            stop: false,
          };
          const scope = get("scope") || (row && !row.weekly ? "one" : "all");
          try {
            const next = change(base, v, scope, row);
            const check =
              scope === "one" ? { ...v, weekly: false } : next.versions.at(-1)!;
            if (
              overlap(next, check) &&
              !confirm(
                "У преподавателя уже есть занятие в это время. Всё равно сохранить?",
              )
            )
              return;
            save(next, base);
          } catch (err) {
            alert((err as Error).message);
          }
        }}
      >
        <div className="bar">
          <h2>{row ? "Изменить занятие" : "Новое занятие"}</h2>
          <button aria-label="Закрыть" type="button" onClick={close}>
            <X />
          </button>
        </div>
        {fixed && (
          <p>
            Проведённое занятие сохранено в истории.{" "}
            {row.weekly
              ? "Изменения вступят в силу со следующего повтора."
              : "Для правки сначала снимите статус."}
          </p>
        )}
        <label>
          Преподаватель
          <input readOnly value={user} />
        </label>
        <label>
          Ученик
          <select required name="student" defaultValue={row?.student ?? ""}>
            <option value="" disabled>
              Выберите ученика
            </option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {!students.length && (
          <p>Сначала добавьте ученика в разделе «Ученики».</p>
        )}
        <div className="pair">
          <label>
            Дата
            <input
              type="date"
              name="date"
              min={min}
              defaultValue={date}
              required
            />
          </label>
          <label>
            Время
            <input
              name="time"
              type="time"
              required
              defaultValue={row?.time ?? "15:00"}
            />
          </label>
        </div>
        <label>
          Продолжительность, мин
          <input
            name="duration"
            type="number"
            min="1"
            max="1440"
            required
            defaultValue={row?.duration ?? 60}
          />
        </label>
        <label>
          Комментарий
          <input name="note" defaultValue={row?.note} />
        </label>
        {!row ? (
          <label className="flex gap-2 items-center">
            <input type="checkbox" name="weekly" defaultChecked />
            Каждую неделю
          </label>
        ) : (
          row.weekly && (
            <select aria-label="Область изменений" name="scope">
              <option value="all">Это и все последующие</option>
              {!fixed && <option value="one">Только это занятие</option>}
            </select>
          )
        )}
        <button disabled={busy || (fixed && !row.weekly)} className="primary">
          Сохранить
        </button>
        {row?.weekly && (
          <button
            type="button"
            disabled={busy}
            className="danger"
            onClick={() => {
              if (
                confirm(
                  "Прекратить с этой даты? Отмеченные занятия останутся в истории.",
                )
              )
                save(change(base, row, "stop", row), base);
            }}
          >
            Прекратить регулярные занятия
          </button>
        )}
      </motion.form>
    </dialog>
  );
}
function Students({ db, save }: { db: DB; save: Save }) {
  const [query, search] = useState(""),
    [archive, toggle] = useState(false);
  return (
    <section className="glass panel">
      <h2>Ученики</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            name =
              String(f.get("surname")).trim() +
              " " +
              String(f.get("first")).trim();
          if (!String(f.get("surname")).trim()) return alert("Введите фамилию");
          if (
            db.students.some(
              (s) => s.name.toLowerCase() === name.trim().toLowerCase(),
            )
          )
            return alert(
              "Ученик уже есть в списке или архиве. Для тёзки уточните имя.",
            );
          save({
            ...db,
            students: [
              ...db.students,
              { id: uid(), name: name.trim(), archived: false },
            ],
          });
          e.currentTarget.reset();
          toggle(false);
          search("");
        }}
      >
        <div className="pair">
          <label>
            Фамилия
            <input name="surname" required />
          </label>
          <label>
            Имя
            <input name="first" />
          </label>
        </div>
        <button className="primary">Добавить ученика</button>
      </form>
      <input
        placeholder="Поиск по фамилии"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <button aria-pressed={archive} onClick={() => toggle(!archive)}>
        Архив
      </button>
      {db.students
        .filter(
          (s) =>
            s.archived === archive &&
            s.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .map((s) => (
          <details key={s.id}>
            <summary>{s.name}</summary>
            <h3>История занятий</h3>
            {db.marks
              .map((m) => local(db, m))
              .filter(
                (m) =>
                  m.student === s.id && (m.status || m.date <= today(zone(db))),
              )
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((m) => (
                <p key={m.series + m.n}>
                  {m.date} · {m.time} · {m.teacher} · {m.duration} мин ·{" "}
                  {statuses[m.status]}
                </p>
              ))}
            <button
              onClick={() =>
                save({
                  ...db,
                  students: db.students.map((x) =>
                    s.id === x.id ? { ...s, archived: !archive } : x,
                  ),
                })
              }
            >
              {archive ? "Восстановить" : "В архив"}
            </button>
          </details>
        ))}
    </section>
  );
}
function Stats({ db }: { db: DB }) {
  const [teacher, filter] = useState(""),
    [a, start] = useState(db.prefs?.start ?? min),
    [b, end] = useState("");
  const rows = counted(db)
    .filter(
      (m) =>
        m.status &&
        (!teacher || m.teacher === teacher) &&
        m.date >= a &&
        (!b || m.date <= b),
    )
    .sort((x, y) => x.date.localeCompare(y.date));
  function summary(list: Lesson[]) {
    const done = list.filter((x) => x.status === 1);
    return (
      <div className="bar">
        <span>Проведено · {done.length}</span>
        <span>{done.reduce((sum, m) => sum + m.duration, 0)} мин</span>
        <span>Отменено · {list.length - done.length}</span>
      </div>
    );
  }
  async function xlsx() {
    const header = [
      "Дата",
      "Время",
      "Ученик",
      "Преподаватель",
      "Минуты",
      "Статус",
    ].map((value) => ({
      value,
      fontWeight: "bold" as const,
      backgroundColor: "#DCEBFF",
    }));
    try {
      await writeXlsxFile(
        [
          header,
          ...rows.map((m) => [
            m.date,
            m.time,
            m.name,
            m.teacher,
            m.duration,
            statuses[m.status],
          ]),
        ],
        {
          sheet: "Занятия",
          columns: [14, 11, 30, 30, 12, 22].map((width) => ({ width })),
        },
      ).toFile("Занятия.xlsx");
    } catch {
      alert("Не удалось создать файл Excel");
    }
  }
  return (
    <section className="glass panel">
      <h2>Статистика</h2>
      <TeacherFilter
        teachers={db.teachers ?? []}
        value={teacher}
        select={filter}
      />
      <div className="pair">
        <label>
          С
          <input
            type="date"
            min={min}
            max={b}
            value={a}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          По
          <input
            type="date"
            min={a}
            value={b}
            onChange={(e) => end(e.target.value)}
          />
        </label>
      </div>
      {summary(rows)}
      <button onClick={xlsx}>
        <Download />
        Экспорт XLSX
      </button>
      <h3>По месяцам</h3>
      {[...new Set(rows.map((m) => m.date.slice(0, 7)))].map((k) => (
        <div key={k}>
          <b>{fmt(k + "-01", { month: "long", year: "numeric" })}</b>
          {summary(rows.filter((m) => m.date.startsWith(k)))}
        </div>
      ))}
    </section>
  );
}
