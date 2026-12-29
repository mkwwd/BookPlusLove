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

test('public detail loads only public copy fields and gates editing on consent and admin status', async () => {
  for (const access of [
    null,
    { isAdmin: false, agreed: true, memberId: 2 },
    { isAdmin: true, agreed: false, memberId: 3 },
    { isAdmin: true, agreed: true, memberId: 4 },
  ]) {
    let selection;
    const query = {
      select(value) {
        selection = value;
        return this;
      },
      eq(column, id) {
        assert.equal(column, 'id');
        assert.equal(id, 79);
        return this;
      },
      maybeSingle: async () => ({ data }),
    };
    const { GET } = load('src/app/api/books/[id]/route.ts', {
      '@/utils/supabase/admin': { pageAccess: async () => access },
      '@/utils/supabase/server': { supabaseServer: { from: () => query } },
      '@/components/BookFavorite': {
        favoriteBookIds: async (ids, member) => {
          assert.equal(member, access?.agreed ? access.memberId : undefined);
          return member ? ids : undefined;
        },
      },
      './bookCategory': { categoryGroupLabel: () => 'Group' },
    });
    const response = await GET(null, { params: Promise.resolve({ id: '79' }) });
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const result = await response.json();
    assert.equal(result.canEdit, Boolean(access?.agreed && access.isAdmin));
    assert.equal(selection.includes('donor'), false);
    assert.match(selection, /book_copies\(id,reg_no,status\)/);
    assert.equal(result.book.id, 79);
    assert.equal(result.book.copies.length, 2);
    assert.equal(result.book.categoryLabel, 'Group > Category');
    assert.equal(result.book.description, 'Summary');
    assert.deepEqual(result.favorites, access?.agreed ? [79] : undefined);
    assert.equal(
      (await GET(null, { params: Promise.resolve({ id: '-12' }) })).status,
      400,
    );
  }
});

test('dialog navigation preserves source, tab and search and removes only book on direct visits', () => {
  const window = {
    location: { href: 'https://library.example/mypage?view=favorites' },
    history: {
      pushState(state, _, url) {
        this.state = state;
        window.location.href = url.href;
      },
      replaceState(state, _, url) {
        this.state = state;
        window.location.href = url.href;
      },
      back() {
        this.returned = true;
      },
    },
  };
  const { openBook, closeBook } = load(
    'src/lib/bookNavigation.ts',
    {},
    {
      window,
      URL,
      location: window.location,
      document: { getElementById: () => null },
    },
  );
  const source = 'favorites-79';
  const event = {
    button: 0,
    currentTarget: { href: window.location.href + '&book=' + source },
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
  openBook(event, source);
  assert.equal(event.defaultPrevented, true);
  assert.equal(window.location.href, event.currentTarget.href);
  closeBook(source);
  assert.equal(window.history.returned, true);
  window.history.state = null;
  window.location.href =
    'https://library.example/books?q=test&page=2&book=search-79';
  closeBook('search-79');
  assert.equal(
    window.location.href,
    'https://library.example/books?q=test&page=2',
  );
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
      resultUrl: `/books?q=${encodeURIComponent(searchQuery)}&page=2&sort=title`,
    }),
  );
  const links = tree.filter((node) => node.type === 'Link');
  assert.equal(links.length, 2);
  for (const link of links) {
    const url = new URL(link.props.href, 'https://library.example');
    assert.equal(url.pathname, '/books');
    assert.equal(url.searchParams.get('book'), 'search-79');
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('sort'), 'title');
    assert.equal(url.searchParams.get('q'), searchQuery);
  }
});

test('detail editor opens shared form, selects copies, refreshes after save and shows confirmation', () => {
  const states = [];
  let cursor = 0;
  let refreshes = 0;
  let invalidations = 0;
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
  tree.find((n) => n.type === 'button' && !n.props.disabled).props.onClick();
  tree = render();
  assert.equal(tree.find((n) => n.type === 'EditBookForm').props.copyId, 101);
  tree
    .find((n) => n.type === 'select')
    .props.onChange({ target: { value: '102' } });
  tree = render();
  const form = tree.find((n) => n.type === 'EditBookForm');
  assert.equal(form.props.copyId, 102);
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
