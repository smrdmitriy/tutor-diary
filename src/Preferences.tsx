import { passwordError, returnUrl } from "./auth";
import { ChevronDown, Check } from "lucide-react";
import { palette } from "./colors";
import { Community } from "./Community";
import { useEffect, useState, useRef } from "react";
import { api } from "./store";
import { type DB, today } from "./model";
import { keyOf, zone } from "./local";

export function Preferences({
  db,
  save,
}: {
  db: DB;
  save: (next: DB) => void;
}) {
  const prefs = db.prefs ?? {};
  const update = (patch: DB["prefs"]) =>
    save({ ...db, prefs: { ...prefs, ...patch } });
  const [message, set] = useState(""),
    [email, show] = useState("");
  useEffect(() => {
    void api?.auth.getUser().then((r) => show(r.data.user?.email ?? ""));
  }, []);
  async function upload(file: File) {
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10000000)
        throw Error();
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const side = Math.min(bitmap.width, bitmap.height);
      canvas
        .getContext("2d")!
        .drawImage(
          bitmap,
          (bitmap.width - side) / 2,
          (bitmap.height - side) / 2,
          side,
          side,
          0,
          0,
          256,
          256,
        );
      bitmap.close();
      update({ avatar: canvas.toDataURL("image/jpeg", 0.85) });
    } catch {
      alert("Выберите изображение JPG, PNG или WebP до 10 МБ");
    }
  }
  const zones = Intl.supportedValuesOf("timeZone");
  const preferred = [
    "Europe/Samara",
    "Europe/Moscow",
    "Asia/Yekaterinburg",
    "UTC",
  ];
  return (
    <>
      <h3>Профиль</h3>
      <ColorPicker
        value={prefs.color ?? "sky"}
        choose={(color) => update({ color })}
      />
      <label>
        <span className="upload">Загрузить аватар</span>
        <input
          type="file"
          className="sr-only"
          aria-label="Аватар"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
          }}
        />
      </label>
      {prefs.avatar && (
        <button onClick={() => update({ avatar: "" })}>Удалить аватар</button>
      )}
      <label>
        Часовой пояс
        <select
          value={zone(db)}
          onChange={(e) => update({ zone: e.target.value })}
        >
          {[...new Set([...preferred, ...zones])].map((z) => (
            <option key={z} value={z}>
              {z.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </label>
      <small>
        Занятия отображаются в выбранном часовом поясе. Еженедельное время
        закреплено по Самаре.
      </small>
      {["email", "password"].map((type) => (
        <form
          key={type}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form),
              value = String(f.get(type));
            if (!api) return set("Требуется подключение Supabase");
            if (type === "password" && value !== f.get("repeat"))
              return set("Пароли не совпадают");
            const { error } = await api.auth.updateUser(
              type === "email" ? { email: value } : { password: value },
              { emailRedirectTo: returnUrl },
            );
            if (error)
              return set(
                passwordError(error) ??
                  "Изменение не сохранено. Проверьте данные и повторно войдите в аккаунт.",
              );
            form.reset();
            set(
              type === "email"
                ? "Подтвердите смену адреса по ссылкам в письмах."
                : "Пароль изменён",
            );
          }}
        >
          <label>
            {type === "email" ? "Новая почта" : "Новый пароль"}
            <input
              type={type}
              required
              name={type}
              placeholder={type === "email" ? email : undefined}
              autoComplete={type === "email" ? "email" : "new-password"}
            />
          </label>
          {type === "password" && (
            <label>
              Повторите пароль
              <input
                type="password"
                name="repeat"
                autoComplete="new-password"
                required
              />
            </label>
          )}
          <button>
            {type === "email" ? "Изменить почту" : "Изменить пароль"}
          </button>
        </form>
      ))}
      <p role="status">{message}</p>
      <h3>Учебный год</h3>
      <small>
        {prefs.start
          ? "Начало текущего периода · " + prefs.start
          : "За всё время"}
        . Изменения касаются только вашей статистики. История и расписание
        сохранятся.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const start = String(new FormData(e.currentTarget).get("start"));
          if (
            confirm(
              "Начать новый период с " +
                start +
                "? В статистику войдут занятия начиная с этой даты.",
            )
          )
            update({ start, ignored: [] });
        }}
      >
        <label>
          Дата начала
          <input
            type="date"
            name="start"

            defaultValue={today(zone(db))}
            required
          />
        </label>
        <button>Начать новый учебный год</button>
      </form>
      <button
        className="danger"
        onClick={() => {
          if (
            confirm(
              "Исключить все текущие отметки из ваших счётчиков и отчётов?",
            )
          )
            update({ ignored: db.marks.filter((m) => m.status).map(keyOf) });
        }}
      >
        Сбросить статистику
      </button>
      {prefs.start || prefs.ignored?.length ? (
        <button onClick={() => update({ start: undefined, ignored: [] })}>
          Вернуть всю статистику
        </button>
      ) : null}
      <Community revision={db.revision} admin={!!db.admin} />
    </>
  );
}

function ColorPicker({
  value,
  choose,
}: {
  value: string;
  choose: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = palette.find(([id]) => id === value) ?? palette[0];
  useEffect(() => {
    if (!open) return;
    function dismiss(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div
      ref={root}
      className="picker"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) close();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget)
          setOpen(false);
      }}
    >
      <div className="bar">
        Цвет моих занятий
        <button
          type="button"
          ref={trigger}
          aria-label="Цвет моих занятий"
          aria-expanded={open}
          aria-controls="pastels"
          onClick={() => setOpen(!open)}
        >
          <span style={{ background: chosen[2] }} />
          <ChevronDown size={18} />
        </button>
      </div>
      {open && (
        <div
          className="palette"
          role="group"
          id="pastels"
          aria-label="Пастельные цвета"
        >
          {palette.map(([id, name, hex]) => (
            <button
              type="button"
              className="sample"
              key={id}
              aria-label={name}
              style={{ background: hex }}
              aria-pressed={value === id}
              onClick={() => {
                close();
                if (id !== value) choose(id);
              }}
            >
              {value === id && <Check size={18} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
