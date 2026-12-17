import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("Accès Google, isolation, conflits et historique", async () => {
  const db = new PGlite();
  const a = "00000000-0000-0000-0000-000000000001";
  const b = "00000000-0000-0000-0000-000000000002";
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table auth.identities(user_id uuid, provider_id text, provider text, identity_data jsonb);
      create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
      create function auth.jwt() returns jsonb language sql as $$select '{"app_metadata":{"provider":"google"}}'::jsonb$$;
      insert into auth.users values ('${a}'), ('${b}');
      insert into auth.identities values
        ('${a}','101','google','{"email":"a@example.org","email_verified":true}'),
        ('${b}','102','google','{"email":"b@example.org","email_verified":true}');
    `);
    await db.exec(await readFile("supabase/migrations/202612170001_tempo.sql","utf8"));
    await db.exec(await readFile("supabase/migrations/202612170004_sync.sql","utf8"));
    const call = (id, rev = null) => db.query(
      "select public.tempo_space($1,$2,$3) as data",
      [id, rev, rev === null ? null : JSON.stringify({rev})]
    ).then(result => result.rows[0].data);
    await db.exec(`set test.uid = '${a}'; set role anon`);
    await assert.rejects(call(a), {code:"42501"});
    await db.exec("set role authenticated");
    await assert.rejects(call(a), {code:"42501"});
    await db.exec("reset role; insert into tempo_private.invites values ('a@example.org'),('b@example.org'); set role authenticated");
    await assert.rejects(db.query("select * from tempo_private.versions"), {code:"42501"});
    for (let i=0;i<12;i++) assert.equal((await call(a,i)).revision,i+1);
    await assert.rejects(call(a,0), {code:"PT409"});
    assert.equal((await call(a)).payload.rev,11);
    const poll = rev => db.query("select public.tempo_space($1,$2) as data", [a,rev]);
    assert.equal((await poll(12)).rows[0].data.payload,null);
    assert.equal((await poll(11)).rows[0].data.payload.rev,11);
    await db.exec(`set test.uid = '${b}'`);
    assert.equal((await call(b)).payload,null);
    await assert.rejects(call(a,12), {code:"42501"});
    await db.exec("reset role");
    assert.equal((await db.query("select * from tempo_private.versions")).rows.length,10);
  } finally { await db.close(); }
});
