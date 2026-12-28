import { returnUrl as link } from "./auth";
import { ChevronDown, X } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { api } from "./store";

type Person = { id: string; teacher: string };
type Contacts = {
  friends: (Person & { state: "friend" | "sent" | "received" })[];
  users: (Person & { email: string; self: boolean })[];
  invites: { email: string; joined: boolean; expired: boolean }[];
};

const friendErrors: Record<string, string> = {
  friend_unavailable:
    "Пользователь не найден. Проверьте адрес и убедитесь, что коллега подтвердил почту.",
  friend_self: "Это ваша почта. Укажите адрес коллеги.",
  friend_exists: "Вы уже друзья.",
  friend_received:
    "У вас есть входящий запрос от этого пользователя. Примите его ниже.",
  friend_sent: "Запрос уже отправлен. Дождитесь ответа коллеги.",
};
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
function registrationMail(address: string, code: string) {
  return mail(
    address,
    "Откройте " +
      link +
      " и выберите «Регистрация». Одноразовый код на 7 дней: " +
      code,
  );
}
// Safari требует начать запись при нажатии, пока сервер ещё готовит код.
async function copyCode(code: Promise<string>) {
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
      const text = code.then((value) => {
        if (!value) throw Error("Нет кода");
        return new Blob([value], { type: "text/plain" });
      });
      await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": text }),
      ]);
    } else {
      const value = await code;
      if (!value) return false;
      await navigator.clipboard.writeText(value);
    }
    return true;
  } catch {
    return false;
  }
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
    [registrationNotice, reportCode] = useState(""),
    [adminNotice, reportAdmin] = useState(""),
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
    emailNow = false,
  ) {
    const report =
      operation === "issue_code"
        ? reportCode
        : operation === "delete_member"
          ? reportAdmin
          : say;
    if (!api) {
      report("Для приглашений подключите Supabase.");
      return;
    }
    if (busy) return;
    wait(true);
    report("");
    try {
      const request = Promise.resolve(api.rpc(operation, params));
      const issuing = operation === "issue_code";
      const code = request.then(({ data, error }) =>
        !error && typeof data === "string" ? data : "",
      );
      const copied = issuing && !emailNow ? copyCode(code) : null;
      const { data, error } = await request;
      if (error || (issuing && !data)) {
        if (
          operation === "invite_friend" &&
          error?.message.startsWith("friend_")
        )
          await refresh();
        report(
          operation === "invite_friend"
            ? (friendErrors[error?.message ?? ""] ??
                "Запрос не отправлен. Проверьте подключение и повторите попытку.")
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
      if (emailNow && operation === "issue_code" && typeof data === "string")
        location.href = registrationMail(params.address, data);
      report(
        copied
          ? (await copied)
            ? "Код скопирован"
            : "Автокопирование недоступно. Выделите код и скопируйте вручную."
          : success,
      );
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
          const emailNow =
            registration &&
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
              "mail";
          if (emailNow && letter?.code && letter.email === address) {
            location.href = registrationMail(address, letter.code);
            return;
          }
          compose(undefined);
          void send(
            registration ? "issue_code" : "invite_friend",
            { address },
            registration
              ? "Приглашение создано. Передайте код получателю."
              : "Запрос появился в кабинете получателя.",
            emailNow,
          );
        }}
      >
        <label>
          {registration ? "Почта нового участника" : "Почта репетитора"}
          <input
            readOnly={busy}
            name="address"
            type="email"
            onChange={() => {
              if (registration) reportCode("");
              if (letter && Boolean(letter.code) === registration)
                compose(undefined);
            }}
            placeholder="name@example.com"
            required
          />
        </label>
        {registration && (
          <button className="primary" value="mail" disabled={busy}>
            Отправить приглашение
          </button>
        )}
        <button disabled={busy}>
          {registration ? "Создать код" : "Пригласить в друзья"}
        </button>
        {letter && Boolean(letter.code) === registration && (
          <>
            <small>{letter.email}</small>
            {letter.code && <code className="select-all">{letter.code}</code>}
            {!registration && (
              <a
                className="primary mail"
                href={mail(
                  letter.email,
                  "Приглашаю вас в друзья. Откройте " +
                    link +
                    " и выберите «Настройки → Входящие запросы», чтобы ответить.",
                )}
              >
                Открыть письмо для отправки
              </a>
            )}
          </>
        )}
      </form>
    );
  }
  function answer(id: string, operation: string, title: string) {
    return (
      <button
        className={operation === "remove" ? "unfriend" : undefined}
        aria-label={title}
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
        {operation === "remove" ? <X size={19} /> : title}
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
              <div
                className={state === "friend" ? "contact friend" : "contact"}
                key={m.id}
              >
                <span>{m.teacher}</span>
                <div className="bar">
                  {state === "received" ? (
                    <>
                      {answer(m.id, "accept", "Принять")}
                      {answer(m.id, "decline", "Отклонить")}
                    </>
                  ) : state === "sent" ? (
                    answer(m.id, "cancel", "Отозвать запрос")
                  ) : (
                    answer(m.id, "remove", "Удалить из друзей: " + m.teacher)
                  )}
                </div>
              </div>
            ))}
          </section>
        );
      })}
      <h3>Приглашения на сайт</h3>
      <small>
        Письмо откроется в почтовом приложении. Кнопка «Создать код» скопирует
        код для указанной почты. Код действует 7 дней.
      </small>
      {invitation(true)}
      {registrationNotice && <p role="status">{registrationNotice}</p>}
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
          {adminNotice && <p role="status">{adminNotice}</p>}
          {book.users.map((u) => (
            <details className="account" name="user-list" key={u.id}>
              <summary>
                <span>
                  {u.teacher}
                  {u.self ? " · Вы" : ""}
                </span>
                <ChevronDown size={18} />
              </summary>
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
            </details>
          ))}
        </>
      )}
    </>
  );
}
