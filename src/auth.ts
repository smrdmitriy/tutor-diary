// Учитываем путь репозитория в GitHub Pages при возврате из письма.
export const returnUrl = new URL(import.meta.env.BASE_URL, location.origin)
  .href;

export function passwordError(error: { code?: string; message: string }) {
  if (error.code === "same_password")
    return "Новый пароль совпадает с текущим.";
  if (error.code !== "weak_password") return;
  const length = error.message.match(/at least (\d+) characters/i)?.[1];
  return length
    ? `Сервис входа требует не менее ${length} символов в пароле.`
    : "Сервис входа отклонил пароль. Попробуйте более надёжный пароль.";
}
