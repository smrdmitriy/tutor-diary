import { createClient } from "@supabase/supabase-js";
import { seed, type DB } from "./model";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const api = url && key ? createClient(url, key) : null;
export const demo = import.meta.env.MODE === "fixture" && !url && !key;
const storage = "fixture-v2";
export async function read(): Promise<DB> {
  if (!api) {
    if (!demo) throw Error();
    if (!localStorage[storage]) localStorage[storage] = JSON.stringify(seed());
    return JSON.parse(localStorage[storage]);
  }
  const { data, error } = await api.rpc("diary");
  if (error) throw Error(error.message);
  if (!data) throw Error("access_revoked");
  return data;
}
export async function write(before: DB, next: DB) {
  if (!api)
    return navigator.locks.request(storage, async () => {
      if ((await read()).revision !== before.revision) throw Error("conflict");
      const result = { ...next, revision: before.revision + 1 };
      localStorage[storage] = JSON.stringify(result);
      return result;
    });
  if (before.prefs !== next.prefs) {
    const { data, error } = await api.rpc("preferences", {
      expected: before.revision,
      settings: next.prefs,
    });
    if (error) throw Error(error.message);
    return data as DB;
  }
  const { data, error } = await api.rpc("save_diary", {
    expected: before.revision,
    people: next.students.filter(
      (s) =>
        before.students.find((x) => s.id === x.id)?.archived !== s.archived,
    ),
    template: next.versions[before.versions.length] ?? null,
    records: next.marks.filter((m) => !before.marks.includes(m)),
  });
  if (error) throw Error(error.message);
  return data as DB;
}
