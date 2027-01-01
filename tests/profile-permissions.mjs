import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("profile upserts require the owner and preserve private fields across reload", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = "10000000-0000-4000-8000-000000000001";
  const other = "10000000-0000-4000-8000-000000000002";
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select current_setting('test.owner', true)::uuid$$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users values ('${owner}'), ('${other}');
  `);
  for (const migration of ["0001_network_core", "0002_security_hardening"]) {
    const url = new URL("../supabase/migrations/" + migration + ".sql", import.meta.url);
    await db.exec(await readFile(url, "utf8"));
  }
  const publish = () => db.query(`
    insert into profiles(user_id, slug, display_name) values ($1, 'demo', 'Demo')
    on conflict(user_id) do update set display_name = excluded.display_name
  `, [owner]);
  const contact = phone => db.query(`
    insert into profile_contact_details(user_id, email, phone) values ($1, 'demo@example.test', $2)
    on conflict(user_id) do update set phone = excluded.phone, email = excluded.email
  `, [owner, phone]);
  const reload = async () => (await db.query(
    "select email, phone from profile_contact_details where user_id = $1", [owner],
  )).rows;
  await db.exec("set role anon");
  await assert.rejects(publish(), /permission denied/);
  await db.exec(`set role authenticated; set test.owner='${owner}'`);
  await publish();
  await contact("11111111");
  await publish();
  await contact("22222222");
  await db.exec(`set test.owner='${other}'`);
  await assert.rejects(publish(), /row-level security/);
  await assert.rejects(contact("33333333"), /row-level security/);
  assert.deepEqual(await reload(), []);
  await db.exec(`set test.owner='${owner}'`);
  assert.deepEqual(await reload(), [{ email: "demo@example.test", phone: "22222222" }]);
});
