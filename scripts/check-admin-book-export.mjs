import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import { createClient } from '@supabase/supabase-js';
import ts from 'typescript';
import * as XLSX from 'xlsx';

function setup({ count = 1251, authStatus, failOnPage } = {}) {
  const calls = [];
  const supabaseServer = createClient(
    'https://example.supabase.co',
    'test-key',
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (url) => {
          const params = new URL(url).searchParams;
          calls.push(params);
          if (calls.length === failOnPage) {
            return Response.json({ message: 'Query failed' }, { status: 500 });
          }
          const lastId = Number(params.get('id')?.replace('gt.', '') ?? -1);
          const limit = Math.min(400, Number(params.get('limit') ?? 1000));
          return Response.json(
            Array.from(
              { length: Math.max(0, Math.min(count - lastId - 1, limit)) },
              (_, i) => {
                const id = lastId + i + 1;
                return {
                  id,
                  reg_no: `MB${String(count - id).padStart(6, '0')}`,
                  status: '대여가능',
                  books: {
                    title: '=not-a-formula',
                    isbn: '0123456789',
                    category_code: '010',
                    pub_date: '2000-02',
                  },
                };
              },
            ),
          );
        },
      },
    },
  );
  const file = 'src/app/api/admin/books/export/route.ts';
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      Response,
      require: (name) =>
        ({
          xlsx: XLSX,
          '@/utils/supabase/admin': {
            requireAdmin: async () => ({
              error: authStatus
                ? Response.json({}, { status: authStatus })
                : null,
            }),
          },
          '@/utils/supabase/server': { supabaseServer },
        })[name],
    },
  );
  return { get: exports.GET, calls };
}

test('exports every registered copy, with text ISBNs, codes and partial dates', async () => {
  const { get, calls } = setup();
  const response = await get();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /spreadsheetml/);
  assert.match(
    response.headers.get('content-disposition'),
    /attachment;.*\.xlsx/,
  );
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual(
    calls.map((params) => params.get('id')),
    [null, 'gt.399', 'gt.799', 'gt.1199', 'gt.1250'],
  );
  assert.ok(calls.every((params) => params.get('order') === 'id.asc'));
  const workbook = XLSX.read(await response.arrayBuffer());
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const [headers, ...rows] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  assert.equal(rows.length, 1251);
  assert.equal(new Set(rows.map((row) => row[0])).size, 1251);
  assert.equal(rows[0][0], 'MB000001');
  assert.equal(rows.at(-1)[0], 'MB001251');
  for (const [label, value] of [
    ['제목', '=not-a-formula'],
    ['ISBN', '0123456789'],
    ['분류번호', '010'],
    ['출판일', '2000-02'],
  ]) {
    const cell =
      sheet[XLSX.utils.encode_cell({ r: 1, c: headers.indexOf(label) })];
    assert.equal(cell.t, 's');
    assert.equal(cell.v, value);
    assert.equal(cell.f, undefined);
  }
});

test('rejects guests and non-admins without querying the catalog', async () => {
  for (const authStatus of [401, 403]) {
    const { get, calls } = setup({ authStatus });
    assert.equal((await get()).status, authStatus);
    assert.equal(calls.length, 0);
  }
});

test('returns a header-only workbook for an empty catalog and no partial workbook on failure', async () => {
  const empty = await setup({ count: 0 }).get();
  const workbook = XLSX.read(await empty.arrayBuffer());
  assert.equal(
    XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], {
      header: 1,
    }).length,
    1,
  );

  const failed = await setup({ failOnPage: 2 }).get();
  assert.equal(failed.status, 500);
  assert.equal(failed.headers.get('content-disposition'), null);
  assert.ok((await failed.json()).error);
});
