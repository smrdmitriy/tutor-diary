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
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;`);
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
          { ...db.versions[0], date },
          JSON.stringify(db.marks),
        ],
      );
  await expect(save(0, "2026-01-01")).rejects.toThrow();
  expect((await save(0, "2027-01-01")).rows[0].d.revision).toBe(1);
  await expect(save(0, "2027-01-01")).rejects.toThrow("conflict");
  await pg.close();
}, 25000);
