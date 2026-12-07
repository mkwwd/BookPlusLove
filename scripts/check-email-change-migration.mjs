import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2];
if (!modulePath) {
  throw new Error(
    'Pass the path to a temporary @electric-sql/pglite/dist/index.js',
  );
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const migration = fs.readFileSync('sql/member-email-sync.sql', 'utf8');

test('Auth and member emails stay aligned, even when the member update fails', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role supabase_auth_admin;
    create schema auth;
    create table auth.users (id uuid primary key, email text unique);
    create table public.users (
      id bigint primary key,
      email text not null check (email not like 'blocked@%')
    );
    grant usage on schema auth to supabase_auth_admin;
    grant select, update on auth.users to supabase_auth_admin;
    grant select on public.users to service_role;
    insert into auth.users values
      ('00000000-0000-0000-0000-000000000001', 'old@example.com'),
      ('00000000-0000-0000-0000-000000000002', 'independent@example.com');
    insert into public.users values (10, 'old@example.com'), (20, 'existing@example.com');
  `);
  await db.exec(migration);
  await db.exec(migration);

  await db.exec('set role service_role');
  const status = async (next) =>
    (
      await db.query(
        'select public.member_email_change_status($1, $2) as status',
        ['old@example.com', next],
      )
    ).rows[0].status;
  assert.equal(await status('new@example.com'), 'ready');
  assert.equal(await status('existing@example.com'), 'email_in_use');
  await db.exec('reset role; set role authenticated');
  await assert.rejects(
    () =>
      db.query(
        "select public.member_email_change_status('old@example.com', 'new@example.com')",
      ),
    /permission denied/,
  );
  await db.exec('reset role; set role supabase_auth_admin');
  await assert.rejects(
    () =>
      db.query(
        "update auth.users set email = 'blocked@example.com' where email = 'old@example.com'",
      ),
    /check constraint/,
  );
  await assert.rejects(
    () =>
      db.query(
        "update auth.users set email = 'existing@example.com' where email = 'old@example.com'",
      ),
    /already in use/,
  );
  await db.exec('reset role');
  assert.equal(
    (await db.query('select email from public.users where id = 10')).rows[0]
      .email,
    'old@example.com',
  );
  assert.equal(
    (
      await db.query(
        "select email from auth.users where id = '00000000-0000-0000-0000-000000000001'",
      )
    ).rows[0].email,
    'old@example.com',
  );

  await db.exec(`
    set role supabase_auth_admin;
    update auth.users set email = 'new@example.com' where email = 'old@example.com';
    update auth.users set email = 'independent-new@example.com' where email = 'independent@example.com';
    reset role;
  `);
  assert.equal(
    (await db.query('select email from public.users where id = 10')).rows[0]
      .email,
    'new@example.com',
  );
  assert.equal(
    (await db.query('select count(*)::int as total from public.users')).rows[0]
      .total,
    2,
  );
  await db.exec(
    'alter table auth.users disable trigger sync_member_auth_email; set role service_role',
  );
  assert.equal(await status('different@example.com'), 'not_ready');
});
