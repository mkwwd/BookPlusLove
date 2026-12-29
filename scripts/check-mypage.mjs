import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

test('email change verifies the session owner and requires synchronization before changing Auth', async () => {
  let user = null;
  let verified = null;
  let status = 'not_ready';
  let authUpdateError = null;
  const calls = [];
  const { PATCH } = load('src/app/api/mypage/email/route.ts', {
    '@/lib/email': {
      isSyntheticEmail: (email) => email.endsWith('@no-email.gcleibook.kr'),
    },
    '@/lib/validation': load('src/lib/validation.ts'),
    '@/utils/supabase/route': {
      createRouteClient: async () => ({
        auth: {
          getUser: async () => ({ data: { user }, error: null }),
          signInWithPassword: async (credentials) => {
            calls.push(['reauth', credentials.email]);
            return { data: { user: verified }, error: null };
          },
          refreshSession: async () => {
            calls.push(['refresh']);
            return { error: null };
          },
        },
      }),
    },
    '@/utils/supabase/server': {
      supabaseServer: {
        rpc: async (name, args) => {
          assert.equal(name, 'member_email_change_status');
          calls.push(['preflight', args.p_current_email, args.p_next_email]);
          return { data: status, error: null };
        },
        auth: {
          admin: {
            updateUserById: async (id, attrs) => {
              calls.push(['update', id, attrs.email, attrs.email_confirm]);
              return { error: authUpdateError };
            },
          },
        },
      },
    },
  });
  const request = (
    email = ' New@Example.com ',
    contentType = 'application/json',
  ) => ({
    headers: new Headers({ 'content-type': contentType }),
    json: async () => ({
      email,
      currentPassword: 'example-password!',
      userId: 'someone-else',
    }),
  });
  assert.equal((await PATCH(request())).status, 401);
  user = { id: 'member-1', email: 'member@example.com' };
  assert.equal((await PATCH(request('not-an-email'))).status, 400);
  assert.equal(
    (await PATCH(request('person@no-email.gcleibook.kr'))).status,
    400,
  );
  assert.equal(
    (await PATCH(request('new@example.com', 'text/plain'))).status,
    415,
  );
  assert.equal((await PATCH(request())).status, 403);
  verified = { id: 'member-2', email: user.email };
  assert.equal((await PATCH(request())).status, 403);
  verified = user;
  assert.equal((await PATCH(request())).status, 503);
  status = 'email_in_use';
  assert.equal((await PATCH(request())).status, 409);
  assert.ok(calls.every(([name]) => name !== 'update'));
  status = 'ready';
  authUpdateError = { code: 'email_exists' };
  assert.equal((await PATCH(request())).status, 409);
  authUpdateError = null;
  const changed = await PATCH(request());
  assert.equal(changed.status, 200);
  assert.deepEqual(await changed.json(), {
    email: 'new@example.com',
    needsLogin: false,
  });
  assert.deepEqual(calls.slice(-4), [
    ['reauth', 'member@example.com'],
    ['preflight', 'member@example.com', 'new@example.com'],
    ['update', 'member-1', 'new@example.com', true],
    ['refresh'],
  ]);
});

test('password changes only follow verification of the current session owner', async () => {
  let user = null;
  let verified = null;
  let authError = null;
  const checks = [];
  const updates = [];
  const { PATCH } = load('src/app/api/mypage/password/route.ts', {
    '@/lib/validation': load('src/lib/validation.ts'),
    '@/utils/supabase/route': {
      createRouteClient: async () => ({
        auth: {
          getUser: async () => ({ data: { user }, error: null }),
          signInWithPassword: async (credentials) => {
            checks.push(credentials);
            return { data: { user: verified }, error: authError };
          },
          updateUser: async (change) => {
            updates.push(change);
            return { error: null };
          },
        },
      }),
    },
  });
  const request = (
    currentPassword = 'currentPassword!',
    password = 'nextPassword!',
  ) => ({
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({
      currentPassword,
      password,
      email: 'different@example.com',
    }),
  });
  assert.equal((await PATCH(request())).status, 401);
  assert.equal(checks.length, 0);
  user = { id: 'member-1', email: 'member@example.com' };
  assert.equal(
    (await PATCH(request('currentPassword!', 'tooShort'))).status,
    400,
  );
  assert.equal(checks.length, 0);
  authError = { status: 400 };
  assert.equal((await PATCH(request())).status, 403);
  authError = { status: 429 };
  assert.equal((await PATCH(request())).status, 429);
  authError = null;
  verified = { id: 'member-2' };
  assert.equal((await PATCH(request())).status, 403);
  assert.equal(updates.length, 0);
  verified = user;
  assert.equal((await PATCH(request())).status, 200);
  assert.equal(checks.at(-1).email, user.email);
  assert.equal(checks.at(-1).password, 'currentPassword!');
  assert.equal(updates[0].password, 'nextPassword!');
  assert.equal(updates[0].current_password, 'currentPassword!');
});

function load(path, dependencies = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      Response,
      TextEncoder,
      require: (name) => {
        assert.ok(name in dependencies, name);
        return dependencies[name];
      },
    },
  );
  return exports;
}

test('history uses book IDs, retains each loan, and sorts by return date', () => {
  const { organizeLoans } = load('src/lib/mypage.ts');
  const book = { id: 0, title: 'Book', author: null, coverUrl: null };
  const rows = [
    { id: 1, book, regNo: 'MB000001', returnedAt: '2026-11-10' },
    { id: 2, book, regNo: 'MB000002', returnedAt: '2026-12-07' },
    { id: 3, book: { ...book, id: 2 }, returnedAt: '2026-12-01' },
    { id: 4, book: null, returnedAt: '2026-12-02' },
    { id: 5, book: null, returnedAt: '2026-11-29' },
    { id: 6, book, returnedAt: null, dueAt: '2026-12-10' },
    { id: 7, book, returnedAt: null, dueAt: '2026-12-08' },
  ];
  const { active, history } = organizeLoans(rows);
  assert.deepEqual(
    Array.from(active, (loan) => loan.id),
    [7, 6],
  );
  assert.deepEqual(
    Array.from(history, (item) => item.key),
    ['book-0', 'loan-4', 'book-2', 'loan-5'],
  );
  assert.deepEqual(
    Array.from(history[0].records, (loan) => loan.id),
    [2, 1],
  );
});

test('loan dates use the Korean calendar day without moving a date-only value', () => {
  const { loanDay, loanStatus } = load('src/lib/mypage.ts');
  assert.equal(loanDay('2026-12-07T15:10:00Z'), '2026-12-08');
  assert.equal(loanDay('2026-12-08'), '2026-12-08');
  assert.equal(loanStatus('2026-12-08', '2026-12-08'), '오늘 반납');
  assert.equal(loanStatus('2026-12-07', '2026-12-08'), '연체');
  assert.equal(loanStatus('2026-12-10', '2026-12-08'), '반납 임박');
  assert.equal(loanStatus('2026-12-12', '2026-12-08'), '대출 중');
});

test('favorites reject unauthenticated requests and ignore caller-supplied user IDs', async () => {
  let member = null;
  const calls = [];
  const query = {
    upsert(values, options) {
      calls.push(['upsert', values, options]);
      return Promise.resolve({ error: null });
    },
    delete() {
      calls.push(['delete']);
      return this;
    },
    eq(key, value) {
      calls.push([key, value]);
      return this;
    },
  };
  const { PUT } = load('src/app/api/mypage/favorites/route.ts', {
    '@/utils/supabase/mypage': { currentMember: async () => member },
    '@/utils/supabase/server': {
      supabaseServer: {
        from(table) {
          assert.equal(table, 'book_favorites');
          return query;
        },
      },
    },
  });
  const request = (saved, bookId = 0, contentType = 'application/json') => ({
    headers: new Headers({ 'content-type': contentType }),
    json: async () => ({ saved, bookId, userId: 999 }),
  });
  assert.equal((await PUT(request(true))).status, 401);
  assert.equal(calls.length, 0);
  member = { id: 10 };
  assert.equal((await PUT(request(true, '0'))).status, 400);
  assert.equal((await PUT(request(true, 0, 'text/plain'))).status, 415);
  assert.equal((await PUT(request(true))).status, 200);
  assert.equal(calls[0][1].user_id, 10);
  assert.equal(calls[0][1].book_id, 0);
  assert.equal((await PUT(request(false))).status, 200);
  assert.deepEqual(calls.slice(1), [
    ['delete'],
    ['user_id', 10],
    ['book_id', 0],
  ]);
});

test('profile changes only update the authenticated member and validate a new parish', async () => {
  let member = null;
  let parish = null;
  const filters = [];
  const updates = [];
  const query = {
    select() {
      return this;
    },
    eq(key, value) {
      filters.push([key, value]);
      return this;
    },
    async maybeSingle() {
      return { data: parish, error: null };
    },
    update(values) {
      updates.push(values);
      return this;
    },
    async single() {
      return { error: null };
    },
  };
  const { PATCH } = load('src/app/api/mypage/profile/route.ts', {
    '@/lib/validation': load('src/lib/validation.ts'),
    '@/utils/supabase/mypage': { currentMember: async () => member },
    '@/utils/supabase/server': { supabaseServer: { from: () => query } },
  });
  const request = (parishId, phone = '01012345678') => ({
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({
      phone,
      parishId,
      id: 999,
      email: 'wrong@example.com',
      role: 'ADMIN',
    }),
  });
  assert.equal((await PATCH(request(3))).status, 401);
  member = { id: 10, email: 'member@example.com', parish_id: 2 };
  assert.equal((await PATCH(request(3, 'invalid'))).status, 400);
  assert.equal((await PATCH(request(3))).status, 400);
  assert.equal(updates.length, 0);
  parish = { id: 3 };
  const saved = await PATCH(request(3));
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { phone: '010-1234-5678', parishId: 3 });
  assert.deepEqual(Object.keys(updates[0]).sort(), ['parish_id', 'phone']);
  assert.deepEqual(filters.slice(-4), [
    ['id', 3],
    ['is_verified', true],
    ['id', 10],
    ['email', 'member@example.com'],
  ]);
});

test('loans and favorites are loaded using only the member filter', async () => {
  const calls = [];
  const sample = {
    id: 4,
    title: 'Book',
    author: null,
    cover_url: '/cover.jpg',
  };
  const { activeLoans, memberFavorites } = load(
    'src/utils/supabase/mypage.ts',
    {
      '@/lib/mypage': load('src/lib/mypage.ts'),
      '@/lib/email': { isSyntheticEmail: () => false },
      '@/utils/supabase/session': {},
      '@/utils/supabase/server': {
        supabaseServer: {
          from(table) {
            return {
              select(fields) {
                assert.match(fields, /cover_url/);
                return this;
              },
              eq(key, value) {
                calls.push([table, key, value]);
                return this;
              },
              is(field, value) {
                assert.equal(field, 'returned_at');
                assert.equal(value, null);
                return this;
              },
              order() {
                return this;
              },
              range() {
                return this;
              },
              async returns() {
                return {
                  data:
                    table === 'loans'
                      ? [
                          {
                            id: 0,
                            book_copies: { reg_no: 'MB001000', books: sample },
                            loaned_at: '2026-11-12',
                            due_at: null,
                            returned_at: null,
                          },
                        ]
                      : [{ books: [sample] }],
                  error: null,
                };
              },
            };
          },
        },
      },
    },
  );
  assert.equal((await activeLoans(10))[0].book.id, 4);
  const favorites = await memberFavorites(10, 0);
  assert.equal(favorites.items[0].id, 4);
  assert.equal(favorites.items[0].coverUrl, sample.cover_url);
  assert.deepEqual(calls, [
    ['loans', 'user_id', 10],
    ['book_favorites', 'user_id', 10],
  ]);
});

test('donations filter by the member ID and retain each donated copy', async () => {
  const book = {
    id: 7,
    title: 'Book',
    author: 'Author',
    cover_url: '/donation.jpg',
  };
  const rows = [
    { id: 9, reg_no: 'MB000009', books: book },
    { id: 8, reg_no: 'MB000008', books: [book] },
  ];
  const filters = [];
  const query = {
    select(fields) {
      assert.equal(fields, 'id, reg_no, books(id, title, author, cover_url)');
      return this;
    },
    eq(...filter) {
      filters.push(filter);
      return this;
    },
    order() {
      return this;
    },
    range() {
      return this;
    },
    async returns() {
      return { data: rows, error: null };
    },
  };
  const { memberDonations } = load('src/utils/supabase/mypage.ts', {
    '@/lib/mypage': load('src/lib/mypage.ts'),
    '@/lib/email': {},
    '@/utils/supabase/session': {},
    '@/utils/supabase/server': {
      supabaseServer: {
        from(table) {
          assert.equal(table, 'book_copies');
          return query;
        },
      },
    },
  });
  const { items: donations } = await memberDonations(0, 0);
  assert.equal(donations[0].book.coverUrl, book.cover_url);
  assert.deepEqual(filters, [['donor_user_id', 0]]);
  assert.deepEqual(
    Array.from(donations, (row) => row.regNo),
    ['MB000009', 'MB000008'],
  );
  assert.deepEqual(
    Array.from(donations, (row) => row.book.id),
    [7, 7],
  );
});
