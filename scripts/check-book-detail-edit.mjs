import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const jsx = {
  jsx: (type, props, key) => ({ type, props, key }),
  jsxs: (type, props, key) => ({ type, props, key }),
};
function load(file, dependencies, globals = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      Response,
      URLSearchParams,
      ...globals,
      require: (name) =>
        name === 'react/jsx-runtime'
          ? jsx
          : (dependencies[name] ??
            (name.startsWith('@/lib/')
              ? load(`src/${name.slice(2)}.ts`, dependencies)
              : {})),
    },
  );
  return exports;
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}
const data = {
  id: 79,
  title: 'Book',
  isbn: '89-7635-268-2',
  pub_date: '2009-02-07',
  author: 'Author',
  publisher: 'Publisher',
  cover_url: '/cover.jpg',
  page: '200',
  price: '11000',
  description: 'Summary',
  volume: '2',
  series_title: 'Series',
  category_code: '010',
  author_code: 'A',
  is_recommended: true,
  aladin_item_id: 123,
  book_categories: {
    label: 'Category',
    main_code: '000',
    book_category_groups: { label: 'Group' },
  },
  book_copies: [
    {
      id: 101,
      reg_no: 'MB000101',
      status: '대여가능',
      donor_name: 'Donor',
      donor_user_id: 7,
    },
    {
      id: 102,
      reg_no: 'MB000102',
      status: '대여중',
      donor_name: null,
      donor_user_id: null,
    },
  ],
};

test('detail editing is admin-only and preserves the selected copy and existing metadata', async () => {
  for (const admin of [false, true]) {
    let selection;
    const query = {
      select(value) {
        selection = value;
        return this;
      },
      eq() {
        return this;
      },
      maybeSingle: async () => ({ data }),
    };
    const { default: Page } = load('src/app/(page)/books/[id]/page.tsx', {
      '@/utils/supabase/admin': {
        requireAdmin: async () => ({
          error: admin ? null : Response.json({}, { status: 403 }),
        }),
      },
      '@/utils/supabase/server': { supabaseServer: { from: () => query } },
      '@/components/BookDetailEditor': { default: 'BookDetailEditor' },
      'next/navigation': {
        notFound() {
          throw new Error('not found');
        },
      },
    });
    const tree = nodes(
      await Page({
        params: Promise.resolve({ id: '79' }),
        searchParams: Promise.resolve({}),
      }),
    );
    const editor = tree.find((node) => node.type === 'BookDetailEditor');
    assert.equal(!!editor, admin);
    assert.equal(selection.includes('donor_name'), admin);
    if (admin) {
      assert.equal(editor.props.books.length, 2);
      const book = editor.props.books[0];
      assert.equal(book.bookId, 79);
      assert.equal(book.copyId, 101);
      assert.equal(book.regNo, 'MB000101');
      assert.equal(book.isRecommended, true);
      assert.equal(book.donorName, 'Donor');
      assert.equal(book.donorUserId, 7);
      assert.equal(book.aladinItemId, 123);
      assert.equal(book.categoryMain, '000');
      assert.equal(book.description, 'Summary');
      assert.equal(book.volume, '2');
      assert.equal(book.seriesTitle, 'Series');
    }
  }
});

test('detail return link follows its source, including after reload', async () => {
  const query = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    maybeSingle: async () => ({ data }),
  };
  const { default: Page } = load('src/app/(page)/books/[id]/page.tsx', {
    '@/utils/supabase/admin': {
      requireAdmin: async () => ({ error: Response.json({}, { status: 401 }) }),
    },
    '@/utils/supabase/server': { supabaseServer: { from: () => query } },
    'next/link': { default: 'Link' },
  });
  for (const [params, href, label] of [
    [{ from: 'home' }, '/', '홈으로'],
    [{ from: 'mypage-donations' }, '/mypage?view=donations', '마이페이지로'],
    [
      { from: 'search', q: '성경 & 사랑' },
      `/books?${new URLSearchParams({ q: '성경 & 사랑' })}`,
      '검색 결과로',
    ],
    [{}, '/books', '도서 검색으로'],
    [
      { from: 'https://example.com', q: ['invalid'] },
      '/books',
      '도서 검색으로',
    ],
  ]) {
    const tree = nodes(
      await Page({
        params: Promise.resolve({ id: '79' }),
        searchParams: Promise.resolve(params),
      }),
    );
    const link = tree.find((node) => node.type === 'Link');
    assert.equal(link.props.href, href);
    assert.ok(JSON.stringify(link.props.children).includes(label));
  }
});

test('search result title and cover links preserve the search phrase', () => {
  const { BookSearchResultRow } = load(
    'src/components/BookSearchResultRow.tsx',
    { 'next/link': { default: 'Link' } },
  );
  const searchQuery = '성경 & 사랑';
  const tree = nodes(
    BookSearchResultRow({
      book: { id: 79, title: 'Book', copies: [], pubDate: null },
      searchQuery,
    }),
  );
  const links = tree.filter((node) => node.type === 'Link');
  assert.equal(links.length, 2);
  for (const link of links) {
    const url = new URL(link.props.href, 'https://library.example');
    assert.equal(url.pathname, '/books/79');
    assert.equal(url.searchParams.get('from'), 'search');
    assert.equal(url.searchParams.get('q'), searchQuery);
  }
});

test('detail editor opens shared form, selects copies, refreshes after save and shows confirmation', () => {
  const states = [];
  let cursor = 0;
  let refreshes = 0;
  let invalidations = 0;
  let queryOptions;
  const dependencies = {
    react: {
      useState(initial) {
        const i = cursor++;
        if (!(i in states)) states[i] = initial;
        return [
          states[i],
          (value) => {
            states[i] = value;
          },
        ];
      },
      useTransition: () => [false, (callback) => callback()],
    },
    'next/navigation': {
      useRouter: () => ({
        refresh() {
          refreshes++;
        },
      }),
    },
    '@tanstack/react-query': {
      useQuery: (options) => {
        queryOptions = options;
        return { data: [], isPending: false, error: null };
      },
      useQueryClient: () => ({
        invalidateQueries() {
          invalidations++;
        },
      }),
    },
    '@/components/BookManagementList': { EditBookForm: 'EditBookForm' },
    '@/components/Modal': { default: 'Modal' },
  };
  const { default: Editor } = load(
    'src/components/BookDetailEditor.tsx',
    dependencies,
    { window: { confirm: () => true } },
  );
  const books = [
    { copyId: 101, regNo: 'MB000101' },
    { copyId: 102, regNo: 'MB000102' },
  ];
  const render = (rows = books) => {
    cursor = 0;
    return nodes(Editor({ books: rows }));
  };
  let tree = render();
  assert.equal(
    tree.some((n) => n.type === 'Modal'),
    false,
  );
  assert.equal(queryOptions.enabled, false);
  tree.find((n) => n.type === 'button' && !n.props.disabled).props.onClick();
  tree = render();
  assert.equal(queryOptions.enabled, true);
  assert.equal(
    tree.find((n) => n.type === 'EditBookForm').props.book.copyId,
    101,
  );
  tree
    .find((n) => n.type === 'select')
    .props.onChange({ target: { value: '102' } });
  tree = render();
  const form = tree.find((n) => n.type === 'EditBookForm');
  assert.equal(form.props.book.copyId, 102);
  assert.equal(form.key, 102);
  assert.equal(form.props.onDelete, undefined);
  form.props.onSaved();
  tree = render();
  assert.equal(
    tree.some((n) => n.type === 'Modal'),
    false,
  );
  assert.ok(tree.some((n) => n.props?.role === 'status'));
  assert.equal(refreshes, 1);
  assert.equal(invalidations, 1);
  assert.ok(render([]).find((n) => n.type === 'button').props.disabled);
});
