import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2];
if (!modulePath)
  throw new Error('Pass the path to @electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(modulePath).href);
const migration = fs.readFileSync('sql/lowercase-member-user-ids.sql', 'utf8');

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create table public.users (id integer primary key, user_id text not null unique, email text not null);
    insert into public.users values (1, 'BookUser', 'legacy@example.com'), (2, 'reader', 'reader@example.com');
  `);
  return db;
}

test('normalization changes only the user ID and prevents future uppercase IDs', async (t) => {
  const db = await fixture(t);
  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual(
    (await db.query('select * from public.users order by id')).rows,
    [
      { id: 1, user_id: 'bookuser', email: 'legacy@example.com' },
      { id: 2, user_id: 'reader', email: 'reader@example.com' },
    ],
  );
  await assert.rejects(
    () =>
      db.query(
        "insert into public.users values (3, 'NewReader', 'new@example.com')",
      ),
    /users_user_id_lowercase/,
  );
});

test('a case-insensitive collision prevents every ID change', async (t) => {
  const db = await fixture(t);
  await db.exec(
    "insert into public.users values (3, 'bookuser', 'other@example.com'), (4, 'AnotherReader', 'extra@example.com')",
  );
  await assert.rejects(() => db.exec(migration), /duplicates found/);
  await db.exec('rollback');
  const { rows } = await db.query(
    'select user_id from public.users order by id',
  );
  assert.deepEqual(
    rows.map(({ user_id }) => user_id),
    ['BookUser', 'reader', 'bookuser', 'AnotherReader'],
  );
});
