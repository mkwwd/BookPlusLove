import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      Buffer,
      URL,
      Response,
      process: { env: {} },
      require(name) {
        if (name.startsWith('@/lib/')) return load(`src/${name.slice(2)}.ts`);
        assert.ok(name in dependencies, name);
        return dependencies[name];
      },
    },
  );
  return exports;
}

test('case-insensitive lookup matches only the complete literal user ID', () => {
  const { userIdMatchPattern, newUserIdError } = load('src/lib/userId.ts');
  const pattern = new RegExp(userIdMatchPattern('Book.*([])'), 'i');
  assert.ok(pattern.test('book.*([])'));
  assert.ok(!pattern.test('xbook.*([])'));
  assert.ok(!pattern.test('booktitle'));
  assert.ok(newUserIdError('BookUser'));
  assert.ok(!newUserIdError('bookuser'));
  assert.ok(!newUserIdError('한글독자'));
});

function stubMembers(userId = 'BookUser') {
  const calls = [];
  const filters = [];
  const user = {
    id: 1,
    user_id: userId,
    email: 'reader@example.com',
    name: 'Reader',
  };
  const db = {
    from(name) {
      assert.equal(name, 'users');
      filters.length = 0;
      return this;
    },
    select() {
      return this;
    },
    eq(column, value) {
      filters.push((row) => row[column] === value);
      return this;
    },
    filter(column, operator, value) {
      assert.equal(operator, 'imatch');
      const pattern = new RegExp(value, 'i');
      filters.push((row) => pattern.test(row[column]));
      return this;
    },
    limit() {
      return this;
    },
    async maybeSingle() {
      return {
        data: filters.every((filter) => filter(user)) ? user : null,
        error: null,
      };
    },
    auth: {
      admin: {
        async createUser(data) {
          calls.push(['create', data]);
          throw Error('Unexpected create');
        },
        async generateLink(data) {
          calls.push(['recover', data.email]);
          return {
            data: { properties: { action_link: 'https://example.com/reset' } },
          };
        },
      },
    },
  };
  return { db, calls };
}

test('login and recovery require the exact stored ID and preserve password case', async () => {
  const { db, calls } = stubMembers('bookuser');
  const server = { '@/utils/supabase/server': { supabaseServer: db } };
  const login = load('src/app/api/login/route.ts', {
    ...server,
    '@/utils/supabase/route': {
      createRouteClient: async () => ({
        auth: {
          async signInWithPassword({ email, password }) {
            calls.push(['login', email, password]);
            return { error: null };
          },
        },
      }),
    },
  });
  const reset = load('src/app/api/users/verify-reset/route.ts', {
    ...server,
    resend: {
      Resend: class {
        emails = { send: async () => ({ error: null }) };
      },
    },
  });
  const password = 'KeEpCase123!';
  const signIn = (userId) =>
    login.POST({ json: async () => ({ userId, password }) });
  const recover = (userId) =>
    reset.POST({
      url: 'https://example.com/api/users/verify-reset',
      json: async () => ({
        userId,
        name: 'Reader',
        email: 'reader@example.com',
      }),
    });
  assert.equal((await signIn('BookUser')).status, 401);
  assert.equal((await recover('BookUser')).status, 404);
  assert.equal((await signIn('bookuser')).status, 200);
  assert.equal((await recover('bookuser')).status, 200);
  assert.deepEqual(calls, [
    ['login', 'reader@example.com', password],
    ['recover', 'reader@example.com'],
  ]);
});

test('signup rejects uppercase IDs and blocks a lowercase variant of an existing ID', async () => {
  const { db, calls } = stubMembers();
  const deps = {
    '@/utils/supabase/server': { supabaseServer: db },
    '@/utils/supabase/admin': { requireAdmin: () => assert.fail('self signup') },
  };
  const { CONSENT_VERSION } = load('src/lib/consent.ts');
  const register = load('src/app/api/members/route.ts', deps);
  const available = load('src/app/api/users/check-user-id/route.ts', deps);
  const body = (userId, overrides = {}) => ({
    json: async () => ({
      termsConsent: true,
      privacyConsent: true,
      sensitiveConsent: false,
      consentVersion: CONSENT_VERSION,
      ...overrides,
      name: 'Reader',
      phone: '010-1234-5678',
      userId,
      password: 'Test12345!',
    }),
  });
  for (const overrides of [
    { termsConsent: false },
    { privacyConsent: false },
    { consentVersion: 'outdated' },
    { baptismalName: 'test' },
    { parishId: 1 },
  ]) {
    assert.equal((await register.POST(body('bookuser', overrides))).status, 400);
  }
  assert.equal((await register.POST(body('NewReader'))).status, 400);
  assert.equal((await register.POST(body('bookuser'))).status, 409);
  assert.deepEqual(calls, []);
  const checked = await available.GET({
    url: 'https://example.com/api/users/check-user-id?userId=bookuser',
  });
  assert.deepEqual(await checked.json(), { available: false });
});

test('editing a member without email does not rename the existing Auth account after ID normalization', async () => {
  const { buildSyntheticEmail } = load('src/lib/email.ts');
  const existing = {
    id: 3,
    email: buildSyntheticEmail('BookUser'),
    user_id: 'bookuser',
  };
  const query = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async maybeSingle() {
      return { data: existing, error: null };
    },
  };
  const { PATCH } = load('src/app/api/admin/members/[memberId]/route.ts', {
    '@/utils/supabase/admin': { requireAdmin: async () => ({ error: null }) },
    '@/utils/supabase/server': {
      supabaseServer: {
        from: () => query,
        auth: {
          admin: {
            async listUsers() {
              assert.fail('Auth email must not be rebuilt');
            },
          },
        },
      },
    },
  });
  const response = await PATCH(
    { json: async () => ({ email: '' }) },
    {
      params: Promise.resolve({ memberId: '3' }),
    },
  );
  assert.equal(response.status, 200);
});

test('member edits find later Auth pages and deletion requires atomic confirmation', async () => {
  const query = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async maybeSingle() {
      return { data: { id: 8, email: 'member@example.org' } };
    },
  };
  const pages = [];
  let updated;
  let result = { error: { code: '23503' } };
  const { PATCH, DELETE } = load(
    'src/app/api/admin/members/[memberId]/route.ts',
    {
      '@/utils/supabase/admin': {
        requireAdmin: async () => ({ email: 'admin@example.org' }),
      },
      '@/utils/supabase/server': {
        supabaseServer: {
          from: () => query,
          auth: {
            admin: {
              async listUsers({ page }) {
                pages.push(page);
                return {
                  data:
                    page === 1
                      ? { users: [], nextPage: 2 }
                      : {
                          users: [
                            { email: 'member@example.org', id: 'login-id' },
                          ],
                        },
                };
              },
              async updateUserById(id) {
                updated = id;
                return { error: null };
              },
            },
          },
          async rpc(name, args) {
            assert.equal(name, 'delete_member_account');
            assert.equal(args.p_member_id, 8);
            assert.equal(args.p_expected_email, 'member@example.org');
            assert.equal(args.p_admin_email, 'admin@example.org');
            return result;
          },
        },
      },
    },
  );
  const context = { params: Promise.resolve({ memberId: '8' }) };
  const response = await PATCH(
    { json: async () => ({ password: 'Example123!' }) },
    context,
  );
  assert.equal(response.status, 200);
  assert.equal(updated, 'login-id');
  assert.deepEqual(pages, [1, 2]);
  assert.equal((await DELETE({}, context)).status, 409);
  result = { error: { code: 'PGRST202' } };
  assert.equal((await DELETE({}, context)).status, 500);
  result = { data: false };
  assert.equal((await DELETE({}, context)).status, 500);
  result = { data: true };
  assert.equal((await DELETE({}, context)).status, 200);
});
