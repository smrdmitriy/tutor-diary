import { useEffect, useState, useRef } from "react";
import { api } from "./store";

type Person = { id: string; teacher: string };
type Contacts = {
  friends: (Person & { state: "friend" | "sent" | "received" })[];
  users: (Person & { email: string; self: boolean })[];
  invites: { email: string; joined: boolean; expired: boolean }[];
};
const link = location.origin + import.meta.env.BASE_URL;
const headings = {
  received: "Входящие запросы",
  sent: "Отправленные запросы",
  friend: "Мои друзья",
};
function mail(address: string, message: string) {
  return (
    "mailto:" +
    encodeURIComponent(address).replace("%40", "@") +
    "?subject=" +
    encodeURIComponent("Дневник репетитора · Приглашение") +
    "&body=" +
    encodeURIComponent(message)
  );
}
export function Community({
  revision,
  admin,
}: {
  revision: number;
  admin: boolean;
}) {
  const [book, setBook] = useState<Contacts>({
    friends: [],
    users: [],
    invites: [],
  });
  const [notice, say] = useState(""),
    [busy, wait] = useState(false);
  const [letter, compose] = useState<{ email: string; code?: string }>();
  const seq = useRef(0);
  async function refresh() {
    if (!api) return;
    const id = ++seq.current;
    const { data, error } = await api.rpc("contacts");
    if (seq.current !== id) return;
    if (error || !data) {
      say("Не удалось загрузить список пользователей.");
      return;
    }
    setBook(data);
  }
  useEffect(() => {
    void refresh();
    return () => {
      seq.current++;
    };
  }, [revision]);
  async function send(
    operation: string,
    params: Record<string, string>,
    success: string,
  ) {
    if (!api) {
      say("Для приглашений подключите Supabase.");
      return;
    }
    if (busy) return;
    wait(true);
    say("");
    try {
      const { data, error } = await api.rpc(operation, params);
      if (error) {
        say(
          operation === "invite_friend"
            ? "Проверьте адрес. Нужен другой зарегистрированный пользователь без активного запроса или дружбы."
            : operation === "issue_code"
              ? "Проверьте адрес. Возможно, пользователь уже зарегистрирован."
              : "Не удалось выполнить действие. Проверьте права и подключение.",
        );
        return;
      }
      if (operation === "issue_code" || operation === "invite_friend")
        compose({
          email: params.address,
          code:
            operation === "issue_code" && typeof data === "string"
              ? data
              : undefined,
        });
      say(success);
      await refresh();
    } finally {
      wait(false);
    }
  }
  function invitation(registration: boolean) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const address = String(
            new FormData(e.currentTarget).get("address"),
          ).trim();
          compose(undefined);
          void send(
            registration ? "issue_code" : "invite_friend",
            { address },
            registration
              ? "Приглашение создано. Передайте код получателю."
              : "Запрос появился в кабинете получателя.",
          );
        }}
      >
        <label>
          {registration ? "Почта нового участника" : "Почта репетитора"}
          <input
            name="address"
            type="email"
            placeholder="name@example.com"
            required
          />
        </label>
        <button disabled={busy}>
          {registration ? "Создать приглашение" : "Пригласить в друзья"}
        </button>
        {letter && Boolean(letter.code) === registration && (
          <>
            <small>{letter.email}</small>
            {letter.code && (
              <>
                <code>{letter.code}</code>
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard.writeText(letter.code!).then(
                      () => say("Код скопирован"),
                      () => say("Скопируйте код вручную"),
                    )
                  }
                >
                  Скопировать код
                </button>
              </>
            )}
            <a
              className="primary mail"
              href={mail(
                letter.email,
                letter.code
                  ? "Откройте " +
                      link +
                      " и выберите «Регистрация». Одноразовый код на 7 дней: " +
                      letter.code
                  : "Приглашаю вас в друзья. Откройте " +
                      link +
                      " и выберите «Настройки → Входящие запросы», чтобы ответить.",
              )}
            >
              Открыть письмо для отправки
            </a>
          </>
        )}
      </form>
    );
  }
  function answer(id: string, operation: string, title: string) {
    return (
      <button
        disabled={busy}
        onClick={() => {
          if (
            operation === "remove" &&
            !confirm("Удалить из друзей и закрыть взаимный доступ к занятиям?")
          )
            return;
          if (operation === "cancel") compose(undefined);
          void send(
            "friend_action",
            { other_id: id, operation },
            "Список друзей обновлён.",
          );
        }}
      >
        {title}
      </button>
    );
  }
  return (
    <>
      <h3>Друзья</h3>
      <small>
        После принятия запроса вы оба увидите занятия и имена учеников друг
        друга. Комментарии и редактирование остаются личными.
      </small>
      {invitation(false)}
      <p role="status">{notice}</p>
      {(["received", "sent", "friend"] as const).map((state) => {
        const entries = book.friends.filter((m) => m.state === state);
        if (!entries.length && state !== "friend") return null;
        return (
          <section key={state}>
            <b>
              {headings[state]} · {entries.length}
            </b>
            {entries.map((m) => (
              <div className="contact" key={m.id}>
                {m.teacher}
                <div className="bar">
                  {state === "received" ? (
                    <>
                      {answer(m.id, "accept", "Принять")}
                      {answer(m.id, "decline", "Отклонить")}
                    </>
                  ) : state === "sent" ? (
                    answer(m.id, "cancel", "Отозвать запрос")
                  ) : (
                    answer(m.id, "remove", "Удалить из друзей")
                  )}
                </div>
              </div>
            ))}
          </section>
        );
      })}
      <h3>Приглашения на сайт</h3>
      <small>
        Код действует 7 дней. Регистрация не открывает доступ к расписанию.
        После регистрации отправьте запрос в друзья.
      </small>
      {invitation(true)}
      {book.invites.map((i) => (
        <div className="contact" key={i.email}>
          {i.email}
          <small>
            {i.joined
              ? "Регистрация пройдена"
              : i.expired
                ? "Срок истёк"
                : "Ожидает регистрации"}
          </small>
        </div>
      ))}
      {admin && (
        <>
          <h3>Все пользователи · {book.users.length}</h3>
          {book.users.map((u) => (
            <div className="contact" key={u.id}>
              <b>
                {u.teacher}
                {u.self ? " · Вы" : ""}
              </b>
              <small>{u.email}</small>
              {!u.self && (
                <>
                  <div className="bar">
                    <button
                      disabled={busy}
                      onClick={async () => {
                        if (
                          !api ||
                          !confirm(
                            "Отправить ссылку для сброса пароля на " +
                              u.email +
                              "?",
                          )
                        )
                          return;
                        wait(true);
                        try {
                          const { error } =
                            await api.auth.resetPasswordForEmail(u.email, {
                              redirectTo: link,
                            });
                          alert(
                            error
                              ? "Не удалось запросить сброс пароля."
                              : "Запрос на отправку ссылки принят.",
                          );
                        } finally {
                          wait(false);
                        }
                      }}
                    >
                      Сбросить пароль
                    </button>
                    <button
                      disabled={busy}
                      className="danger"
                      onClick={() => {
                        if (
                          prompt(
                            "Будут безвозвратно удалены аккаунт, ученики, занятия и история. Для подтверждения введите адрес " +
                              u.email,
                          ) === u.email
                        )
                          void send(
                            "delete_member",
                            { target: u.id },
                            "Пользователь удалён.",
                          );
                      }}
                    >
                      Удалить пользователя
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}
