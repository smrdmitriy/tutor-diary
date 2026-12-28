import { useEffect, useState } from "react";
import { api } from "./store";
import { type DB, clamp, today, min } from "./model";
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
              { emailRedirectTo: location.origin + import.meta.env.BASE_URL },
            );
            if (error)
              return set(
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
              placeholder={type === "email" ? email : "От 10 символов"}
              minLength={type === "password" ? 10 : undefined}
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
        Начало текущего периода · {prefs.start || min}. Изменения касаются
        только вашей статистики. История и расписание сохранятся.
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
            min={min}
            defaultValue={clamp(today(zone(db)))}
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
      {db.admin && <Admin revision={db.revision} />}
    </>
  );
}
type Member = { id: string; teacher: string };
function Admin({ revision }: { revision: number }) {
  const [members, list] = useState<Member[]>([]),
    [links, connect] = useState<{ a: string; b: string }[]>([]),
    [invite, set] = useState<{ address: string; code: string }>();
  async function refresh() {
    if (!api) return;
    const people = await api
      .from("profiles")
      .select("teacher,id")
      .eq("active", true);
    const pairs = await api.from("connections").select("a,b");
    if (people.error || pairs.error)
      return alert("Не удалось загрузить список педагогов");
    list(people.data);
    connect(pairs.data);
  }
  useEffect(() => {
    void refresh();
  }, [revision]);
  async function change(x: string, y: string, enabled: boolean) {
    if (!api) return;
    const { error } = await api.rpc("connect_teachers", { x, y, enabled });
    if (error) return alert("Не удалось изменить доступ");
    await refresh();
  }
  return (
    <>
      <h3>Администрирование</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!api) return;
          const address = String(
            new FormData(e.currentTarget).get("address"),
          ).trim();
          set(undefined);
          const { data, error } = await api.rpc("issue_code", { address });
          if (error)
            return alert(
              "Проверьте адрес. Возможно, пользователь уже зарегистрирован.",
            );
          set({ address, code: data });
        }}
      >
        <label>
          Почта участника
          <input name="address" type="email" required />
        </label>
        <button>Создать приглашение</button>
      </form>
      {invite && (
        <>
          <p>{invite.address} · Код на 7 дней</p>
          <code>{invite.code}</code>
          <a
            className="primary mail"
            href={
              "mailto:" +
              encodeURIComponent(invite.address).replace("%40", "@") +
              "?subject=" +
              encodeURIComponent("Дневник репетитора · Приглашение") +
              "&body=" +
              encodeURIComponent(
                "Откройте " +
                  location.origin +
                  import.meta.env.BASE_URL +
                  " и выберите «Регистрация». Одноразовый код на 7 дней: " +
                  invite.code,
              )
            }
          >
            Открыть письмо для отправки
          </a>
          <button
            onClick={() =>
              navigator.clipboard.writeText(invite.code).then(
                () => alert("Код скопирован"),
                () => alert("Скопируйте код вручную"),
              )
            }
          >
            Скопировать код
          </button>
        </>
      )}
      <h3>Связи педагогов</h3>
      <small>
        Связанные педагоги видят занятия и имена учеников друг друга.
        Комментарии и редактирование остаются личными.
      </small>
      {members.length < 2 ? (
        <p>Для связи нужны два зарегистрированных педагога.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              x = String(f.get("a")),
              y = String(f.get("b"));
            if (x === y) return alert("Выберите разных педагогов");
            void change(x, y, true);
          }}
        >
          {["a", "b"].map((k, i) => (
            <label key={k}>
              Педагог {i + 1}
              <select name={k} defaultValue={members[i].id}>
                {members.map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.teacher}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button>Связать расписания</button>
        </form>
      )}
      {links.map(({ a, b }) => (
        <div className="bar" key={a + b}>
          {members.find((m) => m.id === a)?.teacher} ↔{" "}
          {members.find((m) => m.id === b)?.teacher}
          <button onClick={() => change(a, b, false)}>Отключить</button>
        </div>
      ))}
    </>
  );
}
