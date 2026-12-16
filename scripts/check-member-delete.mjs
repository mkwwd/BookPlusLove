import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { PGlite } = await import(pathToFileURL(process.argv[2]).href);

test('member and login deletion succeeds together or rolls back both', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create table public.users (id bigint primary key, email text, role text);
    create table public.loans (user_id bigint references public.users);
    insert into public.users values (1,'admin@example.org','ADMIN'), (2,'reader@example.org','USER');
    insert into auth.users(email) values ('admin@example.org'), ('Reader@example.org');
    insert into public.loans values (2);
  `);
  await db.exec(fs.readFileSync('sql/delete-member-account.sql', 'utf8'));
  const remove = () =>
    db.query(
      "select public.delete_member_account(2,'reader@example.org','admin@example.org') as ok",
    );
  await db.exec('set role authenticated');
  await assert.rejects(remove, { code: '42501' });
  await db.exec('set role service_role');
  await assert.rejects(remove, { code: '23503' });
  await assert.rejects(
    db.query(
      "select public.delete_member_account(1,'admin@example.org','admin@example.org')",
    ),
  );
  await assert.rejects(
    db.query(
      "select public.delete_member_account(2,'other@example.org','admin@example.org')",
    ),
  );
  await db.exec(`
    reset role;
    delete from public.loans;
    create table auth.blocker (id uuid references auth.users);
    insert into auth.blocker select id from auth.users where lower(email)='reader@example.org';
    set role service_role;
  `);
  await assert.rejects(remove, { code: '23503' });
  await db.exec('reset role; delete from auth.blocker');
  for (const table of ['public.users', 'auth.users']) {
    assert.equal((await db.query('select * from ' + table)).rows.length, 2);
  }
  await db.exec("insert into auth.users(email) values ('reader@example.org')");
  await assert.rejects(remove);
  await db.exec(
    "delete from auth.users where lower(email)='reader@example.org'",
  );
  await assert.rejects(remove);
  await db.exec(
    "insert into auth.users(email) values ('Reader@example.org'); set role service_role",
  );
  assert.equal((await remove()).rows[0].ok, true);
  await db.exec('reset role');
  for (const table of ['public.users', 'auth.users']) {
    assert.deepEqual((await db.query('select email from ' + table)).rows, [
      { email: 'admin@example.org' },
    ]);
  }
});
