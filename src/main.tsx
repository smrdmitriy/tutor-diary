import { passwordError, returnUrl } from "./auth";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion } from "framer-motion";
import { ArrowRight, Sun, Moon, Eye, EyeOff, ArrowLeft } from "lucide-react";
import { api, demo } from "./store";
import { type Teacher } from "./model";
import Diary from "./Diary";
import "./style.css";
const modes = [
  "Войти",
  "Регистрация",
  "Восстановить пароль",
  "Сохранить пароль",
];
const recovery = location.hash.includes("type=recovery");
function App() {
  const [user, setUser] = useState<Teacher | undefined>(
      demo && location.hash === "#fixture" ? "Педагог" : undefined,
    ),
    [mode, go] = useState(recovery ? 3 : -1),
    [dark, theme] = useState(
      localStorage.theme === "dark" ||
        (!localStorage.theme &&
          matchMedia("(prefers-color-scheme:dark)").matches),
    ),
    [msg, say] = useState(
      new URLSearchParams(location.hash.slice(1)).has("error")
        ? "Ссылка недействительна или уже использована. Если почта подтверждена, войдите с паролем."
        : "",
    ),
    [busy, wait] = useState(false),
    [visible, show] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    if (!api) return;
    let generation = 0;
    const { data } = api.auth.onAuthStateChange((event, session) => {
      const id = ++generation;
      if (event === "PASSWORD_RECOVERY") go(3);
      if (!session) {
        setUser(undefined);
        return;
      }
      setTimeout(async () => {
        const result = await api!
          .from("profiles")
          .select("teacher")
          .eq("id", session.user.id)
          .single();
        if (id !== generation) return;
        if (result.data) setUser(result.data.teacher);
        else
          say(
            "Нет доступа к профилю. Проверьте подключение и подтверждение почты.",
          );
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  function switchTo(n: number) {
    go(n);
    say("");
    show(false);
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      get = (n: string) => String(f.get(n)),
      email = get("email").trim(),
      password = get("password"),
      redirectTo = returnUrl;
    if (!api) {
      say("Для работы с аккаунтами подключите Supabase. ");
      return;
    }
    if ((mode === 1 || mode === 3) && password !== get("again"))
      return say("Пароли не совпадают");
    wait(true);
    say("");
    try {
      const result = await (mode === 0
        ? api.auth.signInWithPassword({ email, password })
        : mode === 1
          ? api.auth.signUp({
              email,
              password,
              options: {
                emailRedirectTo: redirectTo,
                data: { teacher: get("teacher"), invite: get("invite").trim() },
              },
            })
          : mode === 2
            ? api.auth.resetPasswordForEmail(email, { redirectTo })
            : api.auth.updateUser({ password }));
      if (result.error) {
        const message = passwordError(result.error);
        if (message) return say(message);
        throw result.error;
      }
      if (mode === 3) switchTo(-1);
      if (mode === 1 && !("session" in result.data && result.data.session)) {
        switchTo(0);
        say(
          "Подтвердите почту по ссылке в письме. Если дневник не откроется автоматически, вернитесь сюда и войдите.",
        );
      }
      if (mode === 2) say("Проверьте почту и перейдите по ссылке из письма.");
    } catch {
      say(
        "Не удалось выполнить запрос. Проверьте данные и подключение. При регистрации укажите уникальное имя и действующий код.",
      );
    } finally {
      wait(false);
    }
  }
  const toggle = (
    <button
      className="theme"
      aria-label="Сменить тему"
      onClick={() => theme(!dark)}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  if (user && mode !== 3)
    return (
      <Diary
        user={user}
        toggle={toggle}
        exit={async () => {
          if (api && (await api.auth.signOut({ scope: "local" })).error)
            return alert("Ошибка выхода");
          setUser(undefined);
          switchTo(-1);
        }}
      />
    );
  return (
    <main className="welcome">
      {toggle}
      <section className="glass intro">
        <motion.img
          initial={{ scale: 0.65, opacity: 0, y: 15 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ duration: 1.15, type: "spring", bounce: 0.32 }}
          src="./logo.png"
          alt="Календарь и ноутбук"
        />
        {mode < 0 ? (
          <>
            <h1>Дневник репетитора</h1>{" "}
            <p className="slogan">Знания. Время. Результат</p>
            <button className="primary" onClick={() => switchTo(0)}>
              Войти <ArrowRight />
            </button>
            <button className="link" onClick={() => switchTo(2)}>
              Забыли пароль?
            </button>
            <button className="link" onClick={() => switchTo(1)}>
              Регистрация
            </button>{" "}
          </>
        ) : (
          <>
            <h2>{modes[mode]}</h2>
            <form onSubmit={submit} key={mode}>
              {mode === 1 && (
                <>
                  <label>
                    Имя преподавателя
                    <input
                      name="teacher"
                      required
                      minLength={2}
                      maxLength={60}
                      placeholder="Имя и фамилия"
                    />{" "}
                  </label>
                  <label>
                    Код приглашения
                    <input name="invite" type="password" autoComplete="off" />
                  </label>
                </>
              )}
              {mode !== 3 && (
                <label>
                  Электронная почта
                  <input
                    type="email"
                    autoComplete="email"
                    name="email"
                    required
                  />
                </label>
              )}
              {mode !== 2 && (
                <>
                  <label>
                    Пароль
                    <div className="relative">
                      <input
                        type={visible ? "text" : "password"}
                        autoComplete={
                          mode ? "new-password" : "current-password"
                        }
                        name="password"
                        required
                      />
                      <button
                        className="eye"
                        type="button"
                        aria-label="Показать или скрыть пароль"
                        onClick={() => show(!visible)}
                      >
                        {visible ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                  </label>
                  {mode !== 0 && (
                    <label>
                      Подтверждение пароля
                      <input
                        name="again"
                        type="password"
                        autoComplete="new-password"
                        required
                      />
                    </label>
                  )}
                </>
              )}
              <button disabled={busy} className="primary">
                {modes[mode]}
              </button>
            </form>
            <button className="link" onClick={() => switchTo(-1)}>
              <ArrowLeft />
              Назад
            </button>
          </>
        )}
        <p role="status">{msg}</p>
      </section>
    </main>
  );
}
document.addEventListener("click", (e) => {
  if ((e.target as Element).closest("button,summary")) navigator.vibrate?.(16);
});
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js");
