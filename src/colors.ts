import type { DB } from "./model";

export const palette = [
  ["sky", "Небесный", "#DCEBFF"],
  ["rose", "Розовый", "#F9DCE8"],
  ["mint", "Мятный", "#D3F2DE"],
  ["lemon", "Лимонный", "#FFF3B9"],
  ["peach", "Персиковый", "#FFDCC7"],
  ["lilac", "Сиреневый", "#E7D9FF"],
  ["aqua", "Бирюзовый", "#C9F0F1"],
  ["sand", "Песочный", "#F1E4CE"],
] as const;

export function tint(db: DB, teacher: string, user: string) {
  const key = teacher === user ? db.prefs?.color : db.colors?.[teacher];
  return palette.find(([id]) => id === key)?.[2] ?? palette[0][2];
}
