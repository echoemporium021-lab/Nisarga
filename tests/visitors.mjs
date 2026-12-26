import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { submitVisitor } from "../src/lib/nisarga.ts";

const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";

test("guest form requires consent and a chosen contact method, handles failed and empty responses", async () => {
  const form = new FormData();
  form.set("full_name", "Visitor");
  await assert.rejects(submitVisitor(owner, form), /confirm sharing/);
  form.set("consent", "on");
  await assert.rejects(submitVisitor(owner, form), /email or phone/);
  form.set("phone", "+1 (202) 555-0146");
  for (const status of [200, 401, 429, 503, 201]) {
    globalThis.fetch = async (url, options) => {
      assert.equal(JSON.parse(options.body).phone, "+12025550146");
      assert.equal(JSON.parse(options.body).email, null);
      assert.equal(options.headers.Authorization, undefined);
      return new Response(null, { status });
    };
    if (status === 201) await submitVisitor(owner, form);
    else await assert.rejects(submitVisitor(owner, form), /retry/i);
  }
});

test("guest submissions, consent, isolation, duplicate handling and owner decision in PostgreSQL", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select current_setting('test.owner',true)::uuid$$;
    grant usage on schema auth to anon,authenticated;
    insert into auth.users values ('${owner}'),('${other}');
  `);
  for (const name of [
    "0001_network_core",
    "0002_security_hardening",
    "0003_visitor_requests",
  ]) {
    await db.exec(
      await readFile(
        new URL("../supabase/migrations/" + name + ".sql", import.meta.url),
        "utf8",
      ),
    );
  }
  await db.exec(`
    insert into public.profiles(user_id,display_name,slug,is_public)
      values ('${owner}','Owner','owner',true),('${other}','Hidden','hidden',false);
    set role anon;
  `);
  const add = (id, email, consent = true) =>
    db.query(
      "insert into visitor_requests(recipient_id,full_name,email,consent) values($1,'Guest',$2,$3)",
      [id, email, consent],
    );
  await assert.rejects(add(other, "v@example.test"), /unavailable/);
  await assert.rejects(
    add(owner, "v@example.test", false),
    /policy|constraint/,
  );
  await assert.rejects(add(owner, null), /constraint/);
  await assert.rejects(add(owner, "invalid"), /constraint/);
  await add(owner, "v@example.test");
  await add(owner, "V@example.test");
  await assert.rejects(
    db.query("select * from visitor_requests"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("update visitor_requests set status='accepted'"),
    /permission denied/,
  );
  await db.exec(`set role authenticated; set test.owner='${other}'`);
  assert.equal(
    (await db.query("select * from visitor_requests")).rows.length,
    0,
  );
  assert.equal(
    (await db.query("update visitor_requests set status='accepted'"))
      .affectedRows,
    0,
  );
  await db.exec(`set test.owner='${owner}'`);
  await assert.rejects(
    db.query("update visitor_requests set email='bad'"),
    /permission denied/,
  );
  const result = await db.query(
    "update visitor_requests set status='accepted' returning status,consent",
  );
  assert.deepEqual(result.rows, [{ status: "accepted", consent: true }]);
  assert.equal(
    (await db.query("update visitor_requests set status='declined'"))
      .affectedRows,
    0,
  );
  await db.exec("set role anon");
  await add(owner, "v@example.test");
  for (let i = 0; i < 59; i++) await add(owner, "guest" + i + "@example.test");
  await assert.rejects(add(owner, "busy@example.test"), /minute/);
});
