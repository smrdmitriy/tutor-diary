import { PGlite } from "@electric-sql/pglite";
import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { seed } from "../src/model";
test("Миграция, приглашения, RLS, транзакции и конфликт ревизий", async () => {
  const pg = new PGlite();
  const sql = (file: string) =>
    readFileSync("supabase/" + file + ".sql", "utf8");
  await pg.exec(`create role anon;create role authenticated;create publication supabase_realtime;
 create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid',true)::uuid$$;`);
  await pg.exec(sql("migrations/20270101000000_diary"));
  const { rows } = await pg.query<{ teacher: string; code: string }>(
    sql("invitations"),
  );
  const invite = (i: number, code: string) =>
    pg.query("insert into auth.users values($1,$2,null)", [
      crypto.randomUUID(),
      { teacher: rows[i].teacher, invite: code },
    ]);
  await expect(invite(0, "wrong")).rejects.toThrow();
  await invite(0, rows[0].code);
  await expect(invite(0, rows[0].code)).rejects.toThrow();
  await invite(1, rows[1].code);
  await pg.exec(
    "select set_config('app.uid',(select id::text from auth.users limit 1),false);set role anon",
  );
  await expect(pg.query("select diary()")).rejects.toThrow();
  await pg.exec("reset role;set role authenticated");
  expect((await pg.query("select * from profiles")).rows).toHaveLength(0);
  await pg.exec(
    "reset role;update auth.users set email_confirmed_at=now();set role authenticated",
  );
  expect((await pg.query("select * from profiles")).rows).toHaveLength(2);
  await expect(pg.exec("delete from students")).rejects.toThrow();
  await expect(pg.query("select * from invitations")).rejects.toThrow();
  const db = seed(),
    save = (rev: number, date: string) =>
      pg.query<{ d: { revision: number } }>(
        "select save_diary($1,$2,$3,$4) d",
        [
          rev,
          JSON.stringify(db.students),
          { ...db.versions[0], date, teacher: rows[0].teacher },
          JSON.stringify(
            db.marks.map((m) => ({ ...m, teacher: rows[0].teacher })),
          ),
        ],
      );
  await expect(save(0, "2026-01-01")).rejects.toThrow();
  expect((await save(0, "2027-01-01")).rows[0].d.revision).toBe(1);
  await expect(save(0, "2027-01-01")).rejects.toThrow("conflict");
  await pg.close();
}, 25000);
test("Команда, адресные коды и взаимная видимость", async () => {
  const pg = new PGlite();
  await pg.exec(`create role anon;create role authenticated;create publication supabase_realtime;
 create schema auth;create table auth.users(id uuid primary key,email text unique,raw_user_meta_data jsonb,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid',true)::uuid$$;`);
  for (const f of ["20270101000000_diary", "20270102000000_team"])
    await pg.exec(readFileSync("supabase/migrations/" + f + ".sql", "utf8"));
  const enter = async (id: string) => {
    await pg.exec("reset role");
    await pg.query("select set_config('app.uid',$1,false)", [id]);
    await pg.exec("set role authenticated");
  };
  const register = async (email: string, teacher: string, invite = "") => {
    const id = crypto.randomUUID();
    await pg.exec("reset role");
    await pg.query("insert into auth.users values($1,$2,$3,null)", [
      id,
      email,
      { teacher, invite },
    ]);
    await enter(id);
    return id;
  };
  const admin = await register("smrdmitriy@gmail.com", "Руководитель");
  const code = async () =>
    (
      await pg.query<{ token: string }>(
        "select issue_code('test@example.com') token",
      )
    ).rows[0].token;
  await expect(code()).rejects.toThrow();
  await pg.exec(
    "reset role;update auth.users set email_confirmed_at=now();set role authenticated",
  );
  const invite = await code();
  await expect(
    register("other@example.com", "Чужой", invite),
  ).rejects.toThrow();
  const member = await register("test@example.com", "Участник", invite);
  await pg.exec(
    "reset role;update auth.users set email_confirmed_at=now();set role authenticated",
  );
  await expect(code()).rejects.toThrow();
  const db = seed(),
    v = { ...db.versions[0], teacher: "Участник", note: "личное" };
  const save = (revision: number) =>
    pg.query("select save_diary($1,$2,$3,'[]')", [
      revision,
      JSON.stringify(db.students),
      v,
    ]);
  await save(2);
  const snapshot = async () =>
    (await pg.query<{ d: typeof db }>("select diary() d")).rows[0].d;
  expect((await snapshot()).versions).toHaveLength(1);
  const link = (on: boolean) =>
    pg.query("select connect_teachers($1,$2,$3)", [admin, member, on]);
  await expect(link(true)).rejects.toThrow();
  await enter(admin);
  expect((await snapshot()).versions).toHaveLength(0);
  await link(true);
  const shared = await snapshot();
  expect(shared.versions).toHaveLength(1);
  expect(shared.versions[0].note).toBeUndefined();
  expect(shared.students).toHaveLength(0);
  await expect(save(4)).rejects.toThrow();
  await expect(
    pg.query("select * from lesson_series_versions"),
  ).rejects.toThrow();
  await link(false);
  expect((await snapshot()).versions).toHaveLength(0);
  await pg.close();
}, 45000);
