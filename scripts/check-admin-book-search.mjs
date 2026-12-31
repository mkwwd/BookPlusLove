import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import { createClient } from '@supabase/supabase-js';
import ts from 'typescript';

function load(file, dependencies, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    Request,
    Response,
    URL,
    URLSearchParams,
    ...globals,
    require: (name) => dependencies[name] ?? {},
  });
  return exports;
}

const bookCopy = load('src/lib/bookCopy.ts', {});

function api({ total = 121, groups, authError, dbError, listError } = {}) {
  const calls = [];
  const supabaseServer = createClient(
    'https://example.supabase.co',
    'test-key',
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (url, options) => {
          const params = new URL(url).searchParams;
          const group = params.has('books.or')
            ? 'text'
            : params.get('reg_no')?.startsWith('neq.')
              ? 'partial'
              : 'exact';
          const count = groups ? groups[group] : total;
          calls.push({
            params,
            method: options.method,
            prefer: new Headers(options.headers).get('prefer'),
          });
          const error =
            dbError ?? (options.method === 'GET' ? listError : null);
          if (error) return Response.json({ message: error }, { status: 500 });
          if (options.method === 'HEAD')
            return new Response(null, {
              headers: { 'content-range': `*/${count}` },
            });
          const offset = Number(params.get('offset') ?? 0);
          const limit = Number(params.get('limit') ?? 1000);
          const rows = Array.from(
            { length: Math.max(0, Math.min(limit, count - offset)) },
            (_, i) => ({
              id:
                (groups
                  ? { exact: 1000, partial: 2000, text: 3000 }[group]
                  : 0) +
                count -
                offset -
                i,
              reg_no: `MB${String(total - offset - i).padStart(6, '0')}`,
              status: '대여가능',
              donor_name: '기증자',
              books: {
                id: 1,
                title: 'First book',
                author: 'Alice',
                category_code: '010',
                is_recommended: false,
              },
            }),
          );
          return Response.json(rows, {
            headers: {
              'content-range': `${offset}-${offset + rows.length - 1}/${count}`,
            },
          });
        },
      },
    },
  );
  const { GET } = load('src/app/api/admin/books/route.ts', {
    '@/lib/bookCopy': bookCopy,
    '@/utils/supabase/admin': {
      requireAdmin: async () => ({ error: authError }),
    },
    '@/utils/supabase/server': { supabaseServer },
  });
  return {
    calls,
    get: (params = '') =>
      GET(new Request(`http://localhost/api/admin/books${params}`)),
  };
}

test('loads only 50 copies, with an exact count in the same query and deterministic descending order', async () => {
  const runtime = api();
  const response = await runtime.get();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.books.length, 50);
  assert.equal(body.books[0].donorName, '기증자');
  assert.equal(body.books[0].categoryCode, '010');
  assert.equal(body.books[0].author, 'Alice');
  assert.equal(body.total, 121);
  assert.equal(body.page, 1);
  assert.equal(body.pageSize, 50);
  assert.deepEqual(
    runtime.calls.map((c) => c.method),
    ['GET'],
  );
  assert.match(runtime.calls[0].prefer, /count=exact/);
  assert.match(runtime.calls[0].params.get('select'), /donor_name/);
  assert.doesNotMatch(
    runtime.calls[0].params.get('select'),
    /donor_user_id|description/,
  );
  assert.equal(runtime.calls[0].params.get('offset'), '0');
  assert.equal(runtime.calls.at(-1).params.get('limit'), '50');
  assert.equal(runtime.calls.at(-1).params.get('order'), 'id.desc');
});

test('second page and a removed last page use the correct bounded range', async () => {
  for (const [total, requested, page, offset, length] of [
    [121, 2, 2, 50, 50],
    [100, 3, 2, 50, 50],
    [121, 99, 3, 100, 21],
  ]) {
    const runtime = api({ total });
    const body = await (await runtime.get(`?page=${requested}`)).json();
    assert.equal(body.page, page);
    assert.equal(body.books.length, length);
    assert.equal(runtime.calls.at(-1).params.get('offset'), String(offset));
    assert.deepEqual(
      runtime.calls.map((c) => Number(c.params.get('offset'))),
      requested === page ? [offset] : [(requested - 1) * 50, 0, offset],
    );
  }
});

test('all four sorts order the full copy result in the DB before pagination, with stable ties', async () => {
  for (const [sort, order] of [
    ['latest', 'id.desc'],
    ['reg_no', 'reg_no.asc.nullslast,id.asc'],
    [
      'category',
      'books(category_code).asc.nullslast,books(author_code).asc.nullslast,reg_no.asc.nullslast,id.asc',
    ],
    ['title', 'books(title).asc.nullslast,reg_no.asc.nullslast,id.asc'],
  ]) {
    const runtime = api();
    const response = await runtime.get(
      `?sort=${sort}&page=2&q=Book&recommended=true`,
    );
    assert.equal(response.status, 200);
    assert.equal(runtime.calls.length, 1);
    const [rows] = runtime.calls;
    assert.equal(rows.params.get('order'), order, sort);
    assert.equal(
      rows.params.get('books.order'),
      null,
      'must sort copies, not the embedded book alone',
    );
    assert.equal(rows.params.get('offset'), '50');
    assert.equal(rows.params.get('limit'), '50');
    assert.equal(rows.params.get('books.is_recommended'), 'eq.true');
    assert.ok(rows.params.has('matched_books.or'));
  }
});

test('search sends a database OR across registration number, title and author without filtering returned metadata', async () => {
  for (const input of ['First', ' Alice ', '서울']) {
    const runtime = api({ total: 1 });
    const body = await (
      await runtime.get(`?q=${encodeURIComponent(input)}`)
    ).json();
    const pattern = JSON.stringify(input.trim());
    for (const { params } of runtime.calls) {
      assert.ok(params.get('select').includes('matched_books:books()'));
      assert.equal(
        params.get('matched_books.or'),
        `(title.imatch.${pattern},author.imatch.${pattern})`,
      );
      assert.equal(
        params.get('or'),
        `(reg_no.imatch.${pattern},matched_books.not.is.null)`,
      );
      assert.equal(params.get('books.or'), null);
    }
    assert.equal(body.books[0].title, 'First book');
  }
});

test('registration searches rank exact, partial and text matches without overlaps', async () => {
  for (const q of ['MB005557', 'mb005557', ' Mb005557 ', '005557', '5557']) {
    const runtime = api({ groups: { exact: 1, partial: 2, text: 1 } });
    const body = await (
      await runtime.get('?q=' + encodeURIComponent(q))
    ).json();
    assert.equal(body.total, 4);
    assert.deepEqual(
      body.books.map((b) => b.copyId),
      [1001, 2002, 2001, 3001],
    );
    const [exact, partial, text] = runtime.calls.map((c) => c.params);
    assert.equal(exact.get('reg_no'), 'eq.MB005557');
    assert.deepEqual(partial.getAll('reg_no'), [
      'neq.MB005557',
      'imatch.' + q.trim(),
    ]);
    const pattern = JSON.stringify(q.trim());
    assert.equal(
      text.get('books.or'),
      `(title.imatch.${pattern},author.imatch.${pattern})`,
    );
    assert.equal(
      text.get('or'),
      `(reg_no.is.null,and(reg_no.neq.MB005557,reg_no.not.imatch.${pattern}))`,
    );
  }
});

test('ranked page two spans the remaining registration matches and the first title matches', async () => {
  const runtime = api({ groups: { exact: 1, partial: 52, text: 60 } });
  const body = await (
    await runtime.get('?q=1&page=2&category=010&recommended=true')
  ).json();
  assert.equal(body.total, 113);
  assert.equal(body.books.length, 50);
  assert.deepEqual(
    body.books.slice(0, 4).map((b) => b.copyId),
    [2003, 2002, 2001, 3060],
  );
  assert.deepEqual(
    runtime.calls.map((c) => c.method),
    ['HEAD', 'HEAD', 'HEAD', 'GET', 'GET'],
  );
  for (const { params } of runtime.calls) {
    assert.equal(params.get('books.category_code'), 'eq.010');
    assert.equal(params.get('books.is_recommended'), 'eq.true');
  }
});

test('field-specific searches restrict matches to the chosen column', async () => {
  for (const field of ['title', 'author']) {
    const runtime = api();
    await runtime.get('?field=' + field + '&q=12');
    assert.equal(runtime.calls.length, 1);
    const { params } = runtime.calls[0];
    assert.equal(params.get('books.or'), '(' + field + '.imatch."12")');
    assert.match(params.get('select'), /books!inner/);
    assert.equal(params.has('reg_no'), false);
  }
  const runtime = api({ total: 1 });
  await runtime.get('?field=reg_no&q=12');
  assert.equal(runtime.calls[0].params.get('reg_no'), 'eq.MB000012');
  const empty = await (await runtime.get('?field=reg_no&q=invalid')).json();
  assert.equal(empty.total, 0);
  assert.equal(runtime.calls.length, 1);
});

test('special characters are literal search text, not filter or regex syntax', async () => {
  const text = 'A.*(B),"C"\\D%_[]';
  const runtime = api({ total: 0 });
  await runtime.get(`?q=${encodeURIComponent(text)}`);
  const quoted = runtime.calls[0].params
    .get('matched_books.or')
    .slice('(title.imatch.'.length)
    .split(',author.imatch.')[0];
  const pattern = JSON.parse(quoted);
  assert.ok(new RegExp(pattern, 'i').test(text));
  assert.ok(!new RegExp(pattern, 'i').test('AXYZB,C\\D%_'));
});

test('empty search has no filter; recommended filter runs on the database for count and rows', async () => {
  const runtime = api();
  await runtime.get('?q=%20%20&recommended=true');
  for (const { params } of runtime.calls) {
    assert.equal(params.get('or'), null);
    assert.equal(params.get('books.is_recommended'), 'eq.true');
    assert.ok(params.get('select').includes('books!inner('));
  }
});

test('empty out-of-range results retry page one', async () => {
  const runtime = api({ total: 0 });
  const body = await (await runtime.get('?page=3&q=missing')).json();
  assert.deepEqual(body, { books: [], total: 0, page: 1, pageSize: 50 });
  assert.deepEqual(
    runtime.calls.map((c) => c.params.get('offset')),
    ['100', '0'],
  );
});

test('category filters count and copies with an inner join alongside search and sorting', async () => {
  for (const extra of ['', '&q=Book&recommended=true&sort=title&page=2']) {
    const runtime = api();
    assert.equal((await runtime.get(`?category=010${extra}`)).status, 200);
    for (const { params } of runtime.calls) {
      assert.equal(params.get('books.category_code'), 'eq.010');
      assert.ok(params.get('select').includes('books!inner('));
    }
    assert.equal(runtime.calls.at(-1).params.get('limit'), '50');
  }
  const empty = api({ total: 0 });
  const result = await (await empty.get('?category=999&page=3')).json();
  assert.equal(result.total, 0);
  assert.equal(result.page, 1);
  assert.equal(empty.calls.length, 2);
  assert.equal(empty.calls.at(-1).params.get('offset'), '0');
});

test('missing-category filter applies to count and copies alongside search, recommendation and sorting', async () => {
  const runtime = api();
  const response = await runtime.get(
    '?category=none&q=Book&recommended=true&sort=title&page=2',
  );
  assert.equal(response.status, 200);
  for (const { params } of runtime.calls) {
    assert.equal(params.get('books.category_code'), 'is.null');
    assert.ok(params.get('select').includes('books!inner('));
    assert.equal(params.get('books.is_recommended'), 'eq.true');
    assert.ok(params.get('or').includes('reg_no.imatch.'));
  }
  assert.equal(runtime.calls.at(-1).params.get('limit'), '50');
  assert.equal(runtime.calls.at(-1).params.get('offset'), '50');
  const empty = api({ total: 0 });
  const body = await (await empty.get('?category=none&page=2')).json();
  assert.equal(body.total, 0);
  assert.equal(body.page, 1);
  assert.equal(empty.calls.length, 2);
  assert.equal(empty.calls.at(-1).params.get('offset'), '0');
});

test('invalid input and non-admin requests do not access the database', async () => {
  for (const params of [
    '?field=unknown',
    '?page=0',
    '?page=-1',
    '?page=1.5',
    '?page=no',
    '?page=9007199254740991',
    '?sort=',
    '?sort=unknown',
    '?sort=title.desc,id',
    '?category=01',
    '?category=010,100',
    '?category=abc',
    `?q=${'a'.repeat(201)}`,
  ]) {
    const runtime = api();
    assert.equal((await runtime.get(params)).status, 400, params);
    assert.equal(runtime.calls.length, 0);
  }
  const runtime = api({
    authError: Response.json({ error: 'Forbidden' }, { status: 403 }),
  });
  assert.equal((await runtime.get()).status, 403);
  assert.equal(runtime.calls.length, 0);
});

test('count and list errors are reported instead of an empty success', async () => {
  for (const options of [
    { dbError: 'count failed' },
    { listError: 'list failed' },
  ]) {
    const response = await api(options).get(
      options.dbError ? '?q=1&page=2' : '',
    );
    assert.equal(response.status, 500);
    assert.equal(
      (await response.json()).error,
      options.dbError ?? options.listError,
    );
  }
});

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}

test('book route passes category parameters to a keyed list so clearing or changing categories resets pagination', async () => {
  const { default: Page } = load('src/app/(page)/admin/books/page.tsx', {
    '@/components/AdminBookList': { default: 'AdminBookList' },
    'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props, key }) },
  });
  for (const [category, expected] of [
    ['010', '010'],
    [' 020 ', '020'],
    [['030', '040'], '030'],
    [undefined, ''],
  ]) {
    const tree = await Page({ searchParams: Promise.resolve({ category }) });
    assert.equal(tree.type, 'AdminBookList');
    assert.equal(tree.props.categoryCode, expected);
    assert.equal(tree.key, expected);
  }
});

function ui(categoryCode = '', categoryView = false, view) {
  const states = [];
  const effects = [];
  const timers = new Map();
  let cursor = 0;
  let timerId = 0;
  const runtime = {
    result: {
      data: {
        books: [
          { copyId: 1, regNo: 'MB000001', title: 'Book', status: '대여가능' },
        ],
        total: 121,
        page: 1,
        pageSize: 50,
      },
    },
    retries: 0,
    calls: [],
  };
  const { default: Page } = load(
    'src/components/BookManagementList.tsx',
    {
      '@/lib/bookCopy': bookCopy,
      '@/lib/regNo': load('src/lib/regNo.ts', {}),
      react: {
        useState(initial) {
          const i = cursor++;
          if (!(i in states)) states[i] = initial;
          return [
            states[i],
            (value) => {
              states[i] =
                typeof value === 'function' ? value(states[i]) : value;
            },
          ];
        },
        useEffect(callback, deps) {
          const i = cursor++;
          if (
            !effects[i] ||
            deps.some((value, index) => value !== effects[i].deps[index])
          ) {
            effects[i]?.cleanup?.();
            effects[i] = { deps, cleanup: callback() };
          }
        },
      },
      '@tanstack/react-query': {
        useQueryClient: () => ({ invalidateQueries() {} }),
        useQuery(options) {
          if (options.queryKey[0] !== 'admin-books') return { data: [] };
          runtime.query = options;
          return {
            ...runtime.result,
            refetch: () => {
              runtime.retries++;
            },
          };
        },
        useMutation: () => ({ mutate() {} }),
      },
      '@/hooks/useHorizontalWheel': {
        useHorizontalWheel: () => ({ current: null }),
      },
      '@/components/BookLabelPrint': { default: 'BookLabelPrint' },
      '@/lib/publicationDate': {
        formatPublicationDate: (value) => value ?? '',
      },
      'react/jsx-runtime': {
        jsx: (type, props) => ({ type, props }),
        jsxs: (type, props) => ({ type, props }),
      },
    },
    {
      setTimeout: (callback) => {
        timers.set(++timerId, callback);
        return timerId;
      },
      clearTimeout: (id) => timers.delete(id),
      fetch: async (url, options) => {
        runtime.calls.push({ url, options });
        return Response.json(runtime.result.data);
      },
    },
  );
  const { default: AdminPage } = load('src/components/AdminBookList.tsx', {
    'react/jsx-runtime': {
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
    },
  });
  const renderHeader = categoryView
    ? undefined
    : AdminPage({ categoryCode, view }).props.renderHeader;
  runtime.render = () => {
    cursor = 0;
    return nodes(Page({ categoryCode, renderHeader, view }));
  };
  runtime.flush = () => {
    for (const callback of timers.values()) callback();
    timers.clear();
  };
  return runtime;
}

test('recent registrations show a removable seven-day filter and request only recent copies', async () => {
  const runtime = ui('', false, 'recent');
  const tree = runtime.render();
  assert.ok(tree.some((node) => node.props.children === '최근 7일 신규 등록'));
  assert.ok(
    tree.some(
      (node) =>
        node.props['aria-label'] === '필터 해제' &&
        node.props.href === '/admin/books',
    ),
  );
  await runtime.query.queryFn({});
  const url = new URL(runtime.calls[0].url, 'http://localhost');
  assert.equal(url.searchParams.get('view'), 'recent');
  assert.ok(runtime.query.queryKey.includes('recent'));
  const db = api();
  const week = 7 * 24 * 60 * 60 * 1000;
  const start = Date.now() - week;
  await db.get(url.search);
  const filter = db.calls[0].params.get('created_at');
  assert.match(filter, /^gte\./);
  const cutoff = Date.parse(filter.slice(4));
  assert.ok(cutoff >= start && cutoff <= Date.now() - week);
});

test('changing the search field keeps the keyword and resets pagination', async () => {
  const runtime = ui();
  runtime
    .render()
    .find((node) => node.props['aria-label'] === '도서 검색어')
    .props.onChange({
      nativeEvent: { isComposing: false },
      target: { value: '서울' },
    });
  runtime.render();
  runtime.flush();
  for (const [field, label] of [
    ['title', '제목'],
    ['author', '저자'],
    ['reg_no', '등록번호'],
    ['all', '전체'],
  ]) {
    runtime
      .render()
      .find((node) => node.type === 'button' && node.props.children === '다음')
      .props.onClick();
    const tree = runtime.render();
    assert.ok(runtime.query.queryKey.includes(2));
    const group = tree.find(
      (node) => node.props['aria-label'] === '도서 검색 조건',
    );
    nodes(group)
      .find((node) => node.props.children === label)
      .props.onClick();
    runtime.render();
    await runtime.query.queryFn({});
    const params = new URL(runtime.calls.at(-1).url, 'http://localhost')
      .searchParams;
    assert.equal(params.get('field'), field);
    assert.equal(params.get('q'), '서울');
    assert.equal(params.get('page'), '1');
    assert.ok(runtime.query.queryKey.includes(field));
  }
});

test('category-scoped book lists retain the filter across search, sort and pages', async () => {
  const runtime = ui('010');
  let tree = runtime.render();
  assert.ok(
    tree.some(
      (node) =>
        node.props['aria-label'] === '필터 해제' &&
        node.props.href === '/admin/books',
    ),
  );
  tree
    .find((node) => node.props['aria-label'] === '도서 검색어')
    .props.onChange({
      nativeEvent: { isComposing: false },
      target: { value: 'MB001' },
    });
  runtime.render();
  runtime.flush();
  tree = runtime.render();
  tree
    .find((node) => node.props['aria-label'] === '도서 정렬')
    .props.onChange({ target: { value: 'title' } });
  runtime
    .render()
    .find((node) => node.type === 'button' && node.props.children === '다음')
    .props.onClick();
  runtime.render();
  await runtime.query.queryFn({});
  const params = new URL(runtime.calls.at(-1).url, 'http://localhost')
    .searchParams;
  assert.equal(params.get('category'), '010');
  assert.equal(params.get('q'), 'MB001');
  assert.equal(params.get('sort'), 'title');
  assert.equal(params.get('page'), '2');
  assert.ok(runtime.query.queryKey.includes('010'));
});

test('missing-category list displays its name, retains the query and can clear the filter', async () => {
  const runtime = ui('none');
  const tree = runtime.render();
  assert.ok(tree.some((node) => node.props.children === '분류번호 없음'));
  assert.ok(
    tree.some(
      (node) =>
        node.props['aria-label'] === '필터 해제' &&
        node.props.href === '/admin/books',
    ),
  );
  await runtime.query.queryFn({});
  assert.equal(
    new URL(runtime.calls.at(-1).url, 'http://localhost').searchParams.get(
      'category',
    ),
    'none',
  );
  assert.ok(runtime.query.queryKey.includes('none'));
});

test('search and sorting sit after the tabs and before the table while management links stay in the heading', () => {
  const tree = ui().render();
  const index = (predicate) => tree.findIndex(predicate);
  const search = index((node) => node.props['aria-label'] === '도서 검색어');
  const sort = index((node) => node.props['aria-label'] === '도서 정렬');
  const tab = index(
    (node) => node.type === 'button' && node.props.children === '추천 도서',
  );
  const table = index((node) => node.type === 'table');
  assert.ok(search > tab && search < table);
  assert.ok(sort > tab && sort < table);
  for (const href of ['/admin/categories', '/admin/books/new']) {
    const link = index((node) => node.props.href === href);
    assert.ok(link >= 0 && link < tab);
  }
});

test('category list controls keep search and editing without global navigation', async () => {
  const runtime = ui('010', true);
  const tree = runtime.render();
  assert.ok(!tree.some((node) => node.type === 'h2'));
  assert.ok(!tree.some((node) => node.props['aria-label'] === '필터 해제'));
  assert.ok(!tree.some((node) => node.props.href?.startsWith('/admin/')));
  assert.ok(tree.some((node) => node.props['aria-label'] === '도서 검색어'));
  assert.ok(tree.some((node) => node.props['aria-label'] === '수정'));
  await runtime.query.queryFn({});
  assert.equal(
    new URL(runtime.calls.at(-1).url, 'http://localhost').searchParams.get(
      'category',
    ),
    '010',
  );
});

test('category views omit the global book tabs, including the missing-category view', async () => {
  const isTab = (node) =>
    node.type === 'button' &&
    ['전체 도서', '추천 도서'].includes(node.props.children);
  for (const code of ['010', 'none']) {
    const runtime = ui(code, true);
    assert.equal(runtime.render().filter(isTab).length, 0);
    await runtime.query.queryFn({});
    const params = new URL(runtime.calls.at(-1).url, 'http://localhost')
      .searchParams;
    assert.equal(params.get('category'), code);
    assert.notEqual(params.get('recommended'), 'true');
  }
  assert.equal(ui().render().filter(isTab).length, 2);
});

test('all-books selection stays pinned left and management stays pinned right', () => {
  const runtime = ui();
  const tree = runtime.render();
  const selectionHeader = tree.find(
    (node) =>
      node.type === 'th' &&
      nodes(node).some(
        (child) => child.props['aria-label'] === '현재 페이지 전체 선택',
      ),
  );
  const selectionCell = tree.find(
    (node) =>
      node.type === 'td' &&
      nodes(node).some((child) => child.props?.type === 'checkbox'),
  );
  assert.ok(selectionHeader);
  assert.ok(selectionCell);
  for (const cell of [selectionHeader, selectionCell]) {
    const classes = cell.props.className.split(' ');
    for (const name of ['sticky', 'left-0', 'z-10', 'bg-white'])
      assert.ok(classes.includes(name), `${cell.type}: ${name}`);
  }
  const header = tree.find(
    (node) => node.type === 'th' && node.props.children === '관리',
  );
  const actions = tree.find(
    (node) =>
      node.type === 'td' &&
      nodes(node).some((child) => child.props?.['aria-label'] === '수정'),
  );
  assert.ok(header);
  assert.ok(actions);
  for (const cell of [header, actions]) {
    const classes = cell.props.className.split(' ');
    for (const name of ['sticky', 'right-0', 'z-10', 'bg-white', 'min-w-16'])
      assert.ok(classes.includes(name), `${cell.type}: ${name}`);
  }
  assert.ok(
    tree.some((node) => node.props?.className?.includes('overflow-auto')),
  );
  const buttons = nodes(actions).filter((node) => node.type === 'button');
  assert.deepEqual(
    buttons.map((node) => node.props['aria-label']),
    ['수정'],
  );
  buttons[0].props.onClick();
  assert.equal(
    runtime.render().find((node) => node.type?.name === 'EditBookForm').props
      .copyId,
    1,
  );
});

test('page controls use server totals and request the next 50 with an abort signal', async () => {
  const runtime = ui();
  const next = runtime
    .render()
    .find((node) => node.type === 'button' && node.props.children === '다음');
  assert.ok(
    next,
    'server total, not the length of this page, must enable pagination',
  );
  next.props.onClick();
  runtime.render();
  const signal = new AbortController().signal;
  await runtime.query.queryFn({ signal });
  const request = runtime.calls[0];
  assert.equal(
    new URL(request.url, 'http://localhost').searchParams.get('page'),
    '2',
  );
  assert.equal(request.options.signal, signal);
  assert.ok(runtime.query.queryKey.includes(2));
});

test('select all tracks partial selection and only changes the displayed page', () => {
  const runtime = ui();
  const first = runtime.result.data.books;
  const boxes = () =>
    runtime
      .render()
      .filter((node) => node.props.type === 'checkbox')
      .map((node) => node.props);
  const toggle = (index, checked) =>
    boxes()[index].onChange({ target: { checked } });
  assert.equal(boxes().length, first.length + 1);
  toggle(0, true);
  assert.equal(boxes()[1].checked, true);
  runtime.result.data.books = [2, 3].map((copyId) => ({
    copyId,
    regNo: 'MB00000' + copyId,
    status: '대여가능',
    title: 'Book',
  }));
  assert.equal(boxes()[0].checked, false);
  toggle(1, true);
  const input = {};
  boxes()[0].ref(input);
  assert.equal(input.indeterminate, true);
  toggle(0, true);
  boxes()[0].ref(input);
  assert.equal(input.indeterminate, false);
  assert.ok(boxes().every((box) => box.checked));
  toggle(0, false);
  assert.ok(boxes().every((box) => !box.checked));
  runtime.result.data.books = first;
  assert.ok(boxes().every((box) => box.checked));
  runtime.result.data.books = [];
  assert.equal(boxes()[0].disabled, true);
  assert.equal(boxes()[0].checked, false);
});

test('the label button counts selected copies and opens their review before printing', () => {
  const runtime = ui();
  const panel = (tree) =>
    tree.find((node) => node.props?.title === '라벨 인쇄할 도서');
  const button = (tree) =>
    tree.find(
      (node) =>
        node.type === 'button' && node.props.children?.includes?.('라벨 인쇄'),
    );
  const checkbox = (tree) =>
    tree.find((node) => node.props?.['aria-label']?.endsWith(' 라벨 선택'));
  let tree = runtime.render();
  assert.equal(panel(tree), undefined);
  assert.equal(button(tree).props.disabled, true);
  checkbox(tree).props.onChange({ target: { checked: true } });
  assert.equal(panel(runtime.render()), undefined);
  assert.equal(button(runtime.render()).props.disabled, false);
  runtime
    .render()
    .find((node) => node.type === 'button' && node.props.children === '다음')
    .props.onClick();
  runtime.result.data = {
    ...runtime.result.data,
    page: 2,
    books: [{ copyId: 2, regNo: 'MB000002', title: 'Second book' }],
  };
  tree = runtime.render();
  assert.equal(checkbox(tree).props.checked, false);
  checkbox(tree).props.onChange({ target: { checked: true } });
  runtime
    .render()
    .find((node) => node.props?.['aria-label'] === '도서 검색어')
    .props.onChange({
      nativeEvent: { isComposing: false },
      target: { value: 'nothing' },
    });
  runtime.render();
  runtime.flush();
  runtime.result.data = { ...runtime.result.data, page: 1, books: [] };
  tree = runtime.render();
  assert.equal(panel(tree), undefined);
  assert.ok(nodes(button(tree)).some((node) => node.props.children === 2));
  button(tree).props.onClick();
  tree = runtime.render();
  const selection = panel(tree);
  assert.ok(selection);
  for (const title of ['Book', 'Second book']) {
    assert.ok(nodes(selection).some((node) => node.props.children === title));
  }
  nodes(selection)
    .find((node) => node.props['aria-label'] === 'MB000001 선택 해제')
    .props.onClick();
  tree = runtime.render();
  assert.equal(
    tree.some((node) => node.props['aria-label'] === 'MB000001 선택 해제'),
    false,
  );
  nodes(panel(tree).props.footer)
    .find((node) => node.props.children?.includes?.('인쇄 미리보기'))
    .props.onClick();
  const dialog = runtime
    .render()
    .find((node) => node.type === 'BookLabelPrint');
  assert.deepEqual(
    Array.from(dialog.props.books, (book) => book.regNo),
    ['MB000002'],
  );
  dialog.props.onClose();
  nodes(panel(runtime.render()).props.footer)
    .find((node) => node.props?.['aria-label'] === '라벨 선택 해제')
    .props.onClick();
  const empty = panel(runtime.render());
  assert.equal(
    nodes(empty.props.footer).find((node) =>
      node.props.children?.includes?.('인쇄 미리보기'),
    ).props.disabled,
    true,
  );
  empty.props.onClose();
  assert.equal(panel(runtime.render()), undefined);
  assert.equal(button(runtime.render()).props.disabled, true);
});

test('sort labels, query key and page reset follow the chosen order without clearing search', async () => {
  const runtime = ui();
  let tree = runtime.render();
  const select = () =>
    runtime
      .render()
      .find(
        (node) =>
          node.type === 'select' && node.props['aria-label'] === '도서 정렬',
      );
  assert.ok(select(), 'sorting control must be available');
  assert.equal(select().props.value, 'latest');
  assert.deepEqual(
    nodes(select())
      .filter((node) => node.type === 'option')
      .map((node) => [node.props.value, node.props.children]),
    [
      ['latest', '최신 등록순'],
      ['reg_no', '등록번호순'],
      ['category', '분류번호순'],
      ['title', '제목순'],
    ],
  );
  tree
    .find((node) => node.props?.['aria-label'] === '도서 검색어')
    .props.onChange({
      nativeEvent: { isComposing: false },
      target: { value: 'Book' },
    });
  runtime.render();
  runtime.flush();
  for (const sort of ['reg_no', 'category', 'title', 'latest']) {
    tree = runtime.render();
    tree
      .find((node) => node.type === 'button' && node.props.children === '다음')
      .props.onClick();
    const oldKey = JSON.stringify(runtime.render() && runtime.query.queryKey);
    select().props.onChange({ target: { value: sort } });
    runtime.render();
    await runtime.query.queryFn({});
    const params = new URL(runtime.calls.at(-1).url, 'http://localhost')
      .searchParams;
    assert.equal(params.get('sort'), sort);
    assert.equal(params.get('page'), '1');
    assert.equal(params.get('q'), 'Book');
    assert.ok(runtime.query.queryKey.includes(sort));
    assert.notEqual(JSON.stringify(runtime.query.queryKey), oldKey);
    assert.equal(select().props.value, sort);
  }
  select().props.onChange({ target: { value: 'title' } });
  runtime
    .render()
    .find(
      (node) => node.type === 'button' && node.props.children === '추천 도서',
    )
    .props.onClick();
  runtime.render();
  await runtime.query.queryFn({});
  const params = new URL(runtime.calls.at(-1).url, 'http://localhost')
    .searchParams;
  assert.equal(params.get('sort'), 'title');
  assert.equal(params.get('recommended'), 'true');
});

test('search clears the draft, keeps leading zeros in results and resets only the keyword', async () => {
  const runtime = ui('010');
  runtime.result.data.total = 866;
  const input = () =>
    runtime.render().find((node) => node.props['aria-label'] === '도서 검색어')
      .props;
  input().onChange({ nativeEvent: {}, target: { value: '003' } });
  runtime.render();
  runtime.flush();
  assert.equal(input().value, '');
  runtime.flush();
  const tree = runtime.render();
  const status = tree.find((node) => node.props.role === 'status');
  assert.equal(status.props.children.join(''), '"003" 검색 결과 866권');
  await runtime.query.queryFn({});
  assert.equal(
    new URL(runtime.calls.at(-1).url, 'http://localhost').searchParams.get('q'),
    '003',
  );
  tree
    .find((node) => node.props['aria-label'] === '검색 초기화')
    .props.onClick();
  runtime.render();
  await runtime.query.queryFn({});
  const params = new URL(runtime.calls.at(-1).url, 'http://localhost')
    .searchParams;
  assert.equal(params.has('q'), false);
  assert.equal(params.get('category'), '010');
  assert.equal(params.get('page'), '1');
});

test('Enter submits immediately after Korean composition finishes', () => {
  const runtime = ui();
  const input = () =>
    runtime.render().find((node) => node.props['aria-label'] === '도서 검색어')
      .props;
  input().onCompositionStart();
  input().onChange({
    nativeEvent: { isComposing: true },
    target: { value: '서' },
  });
  runtime.render();
  runtime.flush();
  assert.equal(input().value, '서');
  input().onCompositionEnd({ currentTarget: { value: '서울' } });
  input().onKeyDown({
    key: 'Enter',
    nativeEvent: { isComposing: false },
    preventDefault() {},
  });
  assert.equal(input().value, '');
  assert.ok(runtime.query.queryKey.includes('서울'));
});

test('search is debounced, resets to page one, and recommended tab has its own DB filter', async () => {
  const runtime = ui();
  let tree = runtime.render();
  tree
    .find((node) => node.type === 'button' && node.props.children === '다음')
    ?.props.onClick();
  tree = runtime.render();
  const before = JSON.stringify(runtime.query.queryKey);
  tree
    .find((node) => node.props?.['aria-label'] === '도서 검색어')
    .props.onChange({
      nativeEvent: { isComposing: false },
      target: { value: ' mb005557 ' },
    });
  runtime.render();
  assert.equal(JSON.stringify(runtime.query.queryKey), before);
  runtime.flush();
  tree = runtime.render();
  await runtime.query.queryFn({});
  let params = new URL(runtime.calls.at(-1).url, 'http://localhost')
    .searchParams;
  assert.equal(params.get('q'), 'MB005557');
  assert.equal(params.get('page'), '1');
  tree
    .find(
      (node) => node.type === 'button' && node.props.children === '추천 도서',
    )
    .props.onClick();
  runtime.render();
  await runtime.query.queryFn({});
  params = new URL(runtime.calls.at(-1).url, 'http://localhost').searchParams;
  assert.equal(params.get('recommended'), 'true');
  assert.ok(!params.get('q'));
  assert.equal(params.get('page'), '1');
});

test('load errors are visible and retryable; corrected last page disables next', () => {
  const runtime = ui();
  runtime.result = { error: new Error('Lookup failed') };
  let tree = runtime.render();
  assert.ok(tree.some((node) => node.props?.role === 'alert'));
  tree
    .find(
      (node) => node.type === 'button' && node.props.children === '다시 시도',
    )
    .props.onClick();
  assert.equal(runtime.retries, 1);
  runtime.result = { data: { books: [], total: 100, page: 2, pageSize: 50 } };
  tree = runtime.render();
  assert.equal(
    tree.find(
      (node) => node.type === 'button' && node.props.children === '다음',
    ).props.disabled,
    true,
  );
});
