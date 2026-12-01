import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import { createClient } from '@supabase/supabase-js';
import ts from 'typescript';
import * as XLSX from 'xlsx';

function load(file, dependencies = {}, extra = '') {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(file, 'utf8') + extra, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      exports,
      Response,
      URL,
      crypto: { randomUUID: () => 'draft-id' },
      require: (name) =>
        dependencies[name] ??
        (name === 'xlsx'
          ? XLSX
          : name.startsWith('@/lib/')
            ? load(`src/${name.slice(2)}.ts`)
            : {}),
    },
  );
  return exports;
}

const { readExcelRows, rowToScannedBook } = load(
  'src/app/(page)/admin/books/new/page.tsx',
  {},
  '\nexport { readExcelRows, rowToScannedBook };',
);

function setup({
  count = 1251,
  authStatus,
  failOnPage,
  blankTail = false,
} = {}) {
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
                  donor_name: blankTail ? null : '기증자',
                  books: {
                    title: '=not-a-formula',
                    isbn: '0123456789',
                    category_code: '010',
                    pub_date: '2000-02',
                    page: '320',
                    description: blankTail ? null : '줄거리 예시',
                    cover_url: blankTail
                      ? null
                      : 'https://example.com/cover.jpg',
                    is_recommended: true,
                  },
                };
              },
            ),
          );
        },
      },
    },
  );
  const { GET } = load('src/app/api/admin/books/export/route.ts', {
    '@/utils/supabase/admin': {
      requireAdmin: async () => ({
        error: authStatus ? Response.json({}, { status: authStatus }) : null,
      }),
    },
    '@/utils/supabase/server': { supabaseServer },
  });
  return { get: GET, calls };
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
  const buffer = await response.arrayBuffer();
  const workbook = XLSX.read(buffer);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const [headers] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  assert.deepEqual(headers, [
    '등록번호',
    '제목',
    '분류코드',
    '저자기호',
    '권차',
    '시리즈명',
    '저자',
    '출판사',
    '출판일',
    '정가',
    'ISBN',
    '쪽수',
    '기증자명',
    '줄거리',
    '표지 URL',
  ]);
  const rows = readExcelRows(buffer);
  assert.equal(rows.length, 1251);
  assert.equal(new Set(rows.map((row) => row[0])).size, 1251);
  assert.equal(rows[0][0], 'MB000001');
  assert.equal(rows.at(-1)[0], 'MB001251');
  assert.equal(rows[0].length, 15);
  assert.deepEqual(Array.from(rows[0].slice(10)), [
    '0123456789',
    '320',
    '기증자',
    '줄거리 예시',
    'https://example.com/cover.jpg',
  ]);
  assert.ok(rows.every((row) => !row.includes('대여가능')));
  for (const [column, value] of [
    ['B2', '=not-a-formula'],
    ['K2', '0123456789'],
    ['C2', '010'],
    ['I2', '2000-02'],
  ]) {
    const cell = sheet[column];
    assert.equal(cell.t, 's');
    assert.equal(cell.v, value);
    assert.equal(cell.f, undefined);
  }
  const book = rowToScannedBook(rows[0], [{ code: '010', main_code: '000' }]);
  assert.equal(book.regNo, 'MB000001');
  assert.equal(book.category, '010');
  assert.equal(book.donorName, '기증자');
  assert.equal(book.description, '줄거리 예시');
  assert.equal(book.page, '320');
  assert.equal(book.coverUrl, 'https://example.com/cover.jpg');
});

test('legacy upload rows retain their fields and new optional cover URLs require HTTP(S)', () => {
  const row = [
    'MB000001',
    'Book',
    '010',
    'A1',
    '1',
    'Series',
    'Author',
    'Publisher',
    '2020',
    '10000',
    'ISBN',
    'Donor',
    'Summary',
  ];
  const legacy = rowToScannedBook(row, []);
  assert.equal(legacy.description, 'Summary');
  assert.equal(legacy.page, undefined);
  assert.equal(legacy.coverUrl, undefined);
  const unsafe = rowToScannedBook(
    [...row.slice(0, 11), '123', ...row.slice(11), 'data:text/plain,abc'],
    [],
  );
  assert.equal(unsafe.page, '123');
  assert.equal(unsafe.coverUrl, undefined);
  const external = rowToScannedBook(
    [...row.slice(0, 11), '', ...row.slice(11), 'http://example.com/cover.jpg'],
    [],
  );
  assert.equal(external.coverUrl, 'http://example.com/cover.jpg');
});

test('a new-format header preserves page counts even when all later columns are blank', () => {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    [
      '등록번호',
      '제목',
      '분류코드',
      '저자기호',
      '권차',
      '시리즈명',
      '저자',
      '출판사',
      '출판일',
      '정가',
      'ISBN',
      '쪽수',
    ],
    ['MB000001', 'Book', '', '', '', '', '', '', '', '', '', 240],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, '전체 도서');
  const rows = readExcelRows(
    XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }),
  );
  assert.equal(rows.length, 1);
  const book = rowToScannedBook(rows[0], []);
  assert.equal(book.page, '240');
  assert.equal(book.donorName, '');
});

test('rejects guests and non-admins without querying the catalog', async () => {
  for (const authStatus of [401, 403]) {
    const { get, calls } = setup({ authStatus });
    assert.equal((await get()).status, authStatus);
    assert.equal(calls.length, 0);
  }
});

test('a download with blank optional columns still imports page count at column L', async () => {
  const response = await setup({ count: 1, blankTail: true }).get();
  const [row] = readExcelRows(await response.arrayBuffer());
  assert.equal(row.length, 15);
  const book = rowToScannedBook(row, []);
  assert.equal(book.page, '320');
  assert.equal(book.donorName, '');
  assert.equal(book.description, undefined);
  assert.equal(book.coverUrl, undefined);
});

test('returns only headers for an empty catalog and no partial workbook on failure', async () => {
  const empty = await setup({ count: 0 }).get();
  const buffer = await empty.arrayBuffer();
  const workbook = XLSX.read(buffer);
  assert.equal(workbook.Sheets[workbook.SheetNames[0]]['!ref'], 'A1:O1');
  assert.equal(readExcelRows(buffer).length, 0);

  const failed = await setup({ failOnPage: 2 }).get();
  assert.equal(failed.status, 500);
  assert.equal(failed.headers.get('content-disposition'), null);
  assert.ok((await failed.json()).error);
});
