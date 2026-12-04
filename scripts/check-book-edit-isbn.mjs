import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import ts from 'typescript';

function load(file, overrides = {}, extra = '', globals = {}) {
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
      require(name) {
        if (name in overrides) return overrides[name];
        if (name.startsWith('@/lib/')) return load(`src/${name.slice(2)}.ts`);
        return {};
      },
      ...globals,
    },
  );
  return exports;
}

test('save validator accepts ISBN-10 including X and ISBN-13, not malformed checksums or text', () => {
  const { isValidIsbn } = load('src/lib/isbn.ts');
  assert.equal(typeof isValidIsbn, 'function');
  for (const value of [
    '0-306-40615-2',
    '0-8044-2957-X',
    '080442957x',
    '9780306406157',
    '978-0-306-40615-7',
  ]) {
    assert.equal(isValidIsbn(value), true, value);
  }
  for (const value of [
    '0306406153',
    '0804429570',
    '9780306406158',
    'ISBN9780306406157',
    '123',
    '',
  ]) {
    assert.equal(isValidIsbn(value), false, value);
  }
});

function patchFixture(existingIsbn = null, updateError = null) {
  const writes = [];
  const supabaseServer = {
    from(table) {
      let isWrite = false;
      const query = new Proxy(
        {},
        {
          get(_, property) {
            if (property === 'then')
              return (resolve, reject) =>
                Promise.resolve({
                  data: isWrite
                    ? null
                    : {
                        id: 1,
                        book_id: 2,
                        books: {
                          isbn: existingIsbn,
                          cover_url: null,
                          pub_date: null,
                        },
                      },
                  error: isWrite ? updateError : null,
                }).then(resolve, reject);
            return (...args) => {
              if (property === 'update') {
                isWrite = true;
                writes.push({ table, values: args[0] });
              }
              return query;
            };
          },
        },
      );
      return query;
    },
  };
  const { PATCH } = load('src/app/api/admin/books/[copyId]/route.ts', {
    '@/utils/supabase/server': { supabaseServer },
    '@/utils/supabase/admin': { requireAdmin: async () => ({ error: null }) },
    '@/utils/supabase/bookCover': {
      withBookCoverCleanup: async (_, response) => response,
    },
  });
  return {
    writes,
    patch: (isbn, fields = {}) =>
      PATCH(
        {
          json: async () => ({
            title: 'Book',
            regNo: 'MB000001',
            status: '대여가능',
            isbn,
            ...fields,
          }),
        },
        { params: Promise.resolve({ copyId: '1' }) },
      ),
  };
}

test('PATCH stores old ISBN without converting it, preserves unchanged legacy values and rejects new invalid values', async () => {
  for (const [existing, input, status] of [
    [null, '0-306-40615-2', 200],
    [null, '0-8044-2957-X', 200],
    [null, '9780306406157', 200],
    ['old-typo', 'old-typo', 200],
    ['old-typo', '9780306406158', 400],
    [null, '0306406153', 400],
    ['0-306-40615-2', '', 200],
  ]) {
    const fixture = patchFixture(existing);
    const response = await fixture.patch(input);
    assert.equal(response.status, status, input);
    if (status === 200)
      assert.equal(fixture.writes[0].values.isbn, input || null);
    else assert.equal(fixture.writes.length, 0);
  }
  const fixture = patchFixture(null, { code: '23505' });
  assert.equal((await fixture.patch('0-306-40615-2')).status, 500);
});

test('book metadata edit writes or clears the new fields without resetting recommendation', async () => {
  const fixture = patchFixture();
  assert.equal(
    (
      await fixture.patch('', {
        description: '  First line\nSecond line  ',
        volume: ' 2 ',
        seriesTitle: ' ',
      })
    ).status,
    200,
  );
  const values = fixture.writes[0].values;
  assert.equal(values.description, 'First line\nSecond line');
  assert.equal(values.volume, '2');
  assert.equal(values.series_title, null);
  assert.equal(Object.hasOwn(values, 'is_recommended'), false);

  const olderClient = patchFixture();
  assert.equal((await olderClient.patch('')).status, 200);
  for (const name of ['description', 'volume', 'series_title']) {
    assert.equal(Object.hasOwn(olderClient.writes[0].values, name), false);
  }
});

test('recommendation changes only book recommendation after admin and input checks', async () => {
  const calls = [];
  let authError = null;
  let data = { id: 0 };
  const { PATCH } = load('src/app/api/admin/books/recommendation/route.ts', {
    '@/utils/supabase/admin': {
      requireAdmin: async () => ({ error: authError }),
    },
    '@/utils/supabase/server': {
      supabaseServer: {
        from(table) {
          calls.push(table);
          return {
            update(values) {
              calls.push(values);
              return this;
            },
            eq(name, value) {
              calls.push([name, value]);
              return this;
            },
            select() {
              return this;
            },
            async maybeSingle() {
              return { data, error: null };
            },
          };
        },
      },
    },
  });
  const patch = (body) => PATCH({ json: async () => body });
  authError = Response.json({}, { status: 403 });
  assert.equal((await patch({ bookId: 0, isRecommended: true })).status, 403);
  authError = null;
  assert.equal((await patch({ bookId: 0, isRecommended: 'true' })).status, 400);
  assert.equal(calls.length, 0);
  for (const isRecommended of [true, false]) {
    assert.equal(
      (await patch({ bookId: 0, isRecommended, title: 'Do not overwrite' }))
        .status,
      200,
    );
    assert.equal(calls[0], 'books');
    assert.deepEqual({ ...calls[1] }, { is_recommended: isRecommended });
    assert.deepEqual(calls[2], ['id', 0]);
    calls.length = 0;
  }
  data = null;
  assert.equal((await patch({ bookId: 0, isRecommended: true })).status, 404);
});

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}

test('ISBN actions sit below the scroll body and preserve apply and close handlers', () => {
  const jsx = {
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
  };
  const { default: Compare } = load('src/components/IsbnCompareModal.tsx', {
    react: { useState: (initial) => [initial(), () => {}] },
    'react/jsx-runtime': jsx,
  });
  let closed = 0;
  let applied = 0;
  const comparison = Compare({
    fields: ['title'],
    result: { nationalLibrary: null },
    currentValues: { title: 'Book' },
    onClose: () => closed++,
    onApply: () => applied++,
  });
  assert.ok(
    comparison.props.footer,
    'actions must be passed outside the scrolling content',
  );
  const buttons = nodes(comparison.props.footer).filter(
    (n) => n.type === 'button',
  );
  assert.deepEqual(
    buttons.map((n) => n.props.children),
    ['취소', '가져오기'],
  );
  buttons[0].props.onClick();
  buttons[1].props.onClick();
  assert.equal(closed, 1);
  assert.equal(applied, 1);
  const { default: Modal } = load('src/components/Modal.tsx', {
    'react/jsx-runtime': jsx,
  });
  const shell = Modal(comparison.props).props.children;
  const [, body, footer] = shell.props.children;
  assert.match(body.props.className, /min-h-0/);
  assert.match(body.props.className, /overflow-y-auto/);
  assert.equal(footer.props.children, comparison.props.footer);
  assert.match(footer.props.className, /shrink-0/);
  assert.ok(!nodes(body).some((n) => n.props.children === '가져오기'));
  const ordinary = Modal({ title: 'Test', onClose() {}, children: 'Content' })
    .props.children;
  assert.ok(
    !ordinary.props.children[2],
    'existing modals must not gain an empty footer',
  );
});

test('ISBN lookup sends a bounded request and explains a timeout', async () => {
  let duration;
  const signal = AbortSignal.abort(
    new DOMException('Timed out', 'TimeoutError'),
  );
  const { fetchIsbnLookup } = load(
    'src/components/IsbnCompareModal.tsx',
    {},
    '',
    {
      AbortSignal: {
        timeout: (ms) => {
          duration = ms;
          return signal;
        },
      },
      fetch: async (_, options) => {
        assert.equal(options?.signal, signal);
        throw signal.reason;
      },
    },
  );
  await assert.rejects(fetchIsbnLookup('89-01-15084-0'), /조회 시간이 초과/);
  assert.equal(duration, 20000);
});

test('ISBN comparison enlarges desktop covers without cropping and keeps compact side-by-side choices on mobile', () => {
  const { default: Compare } = load('src/components/IsbnCompareModal.tsx', {
    react: { useState: (initial) => [initial(), () => {}] },
    'react/jsx-runtime': {
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
    },
  });
  const urls = [
    'https://example.com/library.jpg',
    'https://example.com/current.jpg',
  ];
  const tree = nodes(
    Compare({
      fields: ['coverUrl'],
      result: {
        nationalLibrary: { coverUrl: urls[0] },
      },
      currentValues: { coverUrl: urls[1] },
      onApply() {},
      onClose() {},
    }),
  );
  const images = tree.filter((node) => node.type === 'img');
  assert.deepEqual(
    images.map((node) => node.props.src),
    urls,
  );
  for (const image of images) {
    for (const className of [
      'h-24',
      'w-16',
      'sm:h-48',
      'sm:w-36',
      'max-w-full',
      'object-contain',
    ])
      assert.ok(
        image.props.className.split(' ').includes(className),
        className,
      );
    assert.ok(!image.props.className.includes('object-cover'));
  }
  const choices = tree.find(
    (node) =>
      node.type === 'div' &&
      nodes(node).filter((child) => child.type === 'img').length === 2 &&
      node.props.className === 'flex gap-2',
  );
  assert.ok(
    choices,
    'cover choices must remain side by side at every viewport',
  );
});

test('successful edit closes the modal and leaves a dismissible success notice; opening another edit clears it', () => {
  const states = [];
  let cursor = 0;
  let invalidations = 0;
  const book = {
    copyId: 1,
    bookId: 2,
    title: 'Book',
    isbn: '0-306-40615-2',
    regNo: 'MB000001',
    status: '대여가능',
    pubDate: null,
  };
  const { default: Page } = load('src/components/BookManagementList.tsx', {
    react: {
      useEffect() {},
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
    },
    '@tanstack/react-query': {
      useQueryClient: () => ({
        invalidateQueries: ({ predicate }) => {
          assert.equal(
            predicate({ queryKey: ['admin-books', 'all', '010'] }),
            true,
          );
          assert.equal(predicate({ queryKey: ['admin-categories'] }), true);
          assert.equal(predicate({ queryKey: ['admin-parishes'] }), false);
          invalidations++;
        },
      }),
      useQuery: ({ queryKey }) => ({
        data:
          queryKey[0] === 'admin-books'
            ? { books: [book], total: 1, page: 1, pageSize: 50 }
            : [],
      }),
      useMutation: () => ({ mutate() {} }),
    },
    '@/hooks/useHorizontalWheel': {
      useHorizontalWheel: () => ({ current: null }),
    },
    'react/jsx-runtime': {
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
    },
  });
  const render = () => {
    cursor = 0;
    return nodes(Page());
  };
  let tree = render();
  assert.equal(
    tree.some((n) => n.props?.role === 'status'),
    false,
  );
  tree.find((n) => n.props?.['aria-label'] === '수정').props.onClick();
  tree = render();
  const form = tree.find((n) => n.type?.name === 'EditBookForm');
  assert.ok(form);
  form.props.onSaved();
  tree = render();
  assert.equal(
    tree.some((n) => n.type?.name === 'EditBookForm'),
    false,
  );
  assert.ok(tree.find((n) => n.props?.role === 'status'));
  assert.equal(invalidations, 1);
  tree.find((n) => n.props?.['aria-label'] === '알림 닫기').props.onClick();
  assert.equal(
    render().some((n) => n.props?.role === 'status'),
    false,
  );
  tree.find((n) => n.props?.['aria-label'] === '수정').props.onClick();
  render()
    .find((n) => n.type?.name === 'EditBookForm')
    .props.onSaved();
  render()
    .find((n) => n.props?.['aria-label'] === '수정')
    .props.onClick();
  assert.equal(
    render().some((n) => n.props?.role === 'status'),
    false,
  );
});

test('edit form accepts an old ISBN and calls onSaved only after PATCH succeeds', async () => {
  for (const ok of [true, false]) {
    let saved = 0;
    let sent;
    let pending;
    let error;
    const { EditBookForm } = load(
      'src/components/BookManagementList.tsx',
      {
        react: { useState: (initial) => [initial, () => {}] },
        '@tanstack/react-query': {
          useMutation: (options) => ({
            mutate() {
              pending = options
                .mutationFn()
                .then(() => options.onSuccess?.())
                .catch((e) => {
                  error = e;
                });
            },
          }),
        },
        'react/jsx-runtime': {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        },
      },
      '\nexport { EditBookForm };',
      {
        fetch: async (_, options) => {
          sent = JSON.parse(options.body);
          return Response.json(ok ? { ok: true } : { error: 'Save failed' }, {
            status: ok ? 200 : 500,
          });
        },
      },
    );
    const tree = nodes(
      EditBookForm({
        book: {
          copyId: 1,
          title: 'Book',
          isbn: '0-8044-2957-X',
          regNo: 'MB000001',
          status: '대여가능',
          aladinItemId: 12345,
          description: 'Summary',
          volume: '2',
          seriesTitle: 'Series',
        },
        categories: [],
        onSaved: () => {
          saved++;
        },
        onDelete() {},
        isDeleting: false,
      }),
    );
    for (const [name, value] of [
      ['description', 'Summary'],
      ['volume', '2'],
      ['seriesTitle', 'Series'],
    ]) {
      assert.equal(
        tree.find((node) => node.props.name === name)?.props.value,
        value,
      );
    }
    tree
      .find((n) => n.type === 'button' && n.props.children === '저장')
      .props.onClick();
    assert.ok(pending, 'Save mutation must run for an ISBN-10 book');
    await pending;
    assert.equal(sent.isbn, '0-8044-2957-X');
    assert.equal(sent.description, 'Summary');
    assert.equal(sent.volume, '2');
    assert.equal(sent.seriesTitle, 'Series');
    assert.equal(Object.hasOwn(sent, 'isRecommended'), false);
    assert.equal(
      sent.aladinItemId,
      12345,
      'existing attribution must survive edits',
    );
    assert.equal(saved, ok ? 1 : 0);
    assert.equal(Boolean(error), !ok);
  }
});

test('edit recommendation buttons update immediately and keep unsaved form changes', async () => {
  const states = [];
  const requests = [];
  let cursor = 0;
  let pending;
  let changed = 0;
  const { EditBookForm } = load(
    'src/components/BookManagementList.tsx',
    {
      react: {
        useState(initial) {
          const index = cursor++;
          if (!(index in states)) states[index] = initial;
          return [
            states[index],
            (value) => {
              states[index] = value;
            },
          ];
        },
      },
      '@tanstack/react-query': {
        useMutation: (options) => ({
          mutate(variables) {
            pending = options
              .mutationFn(variables)
              .then((result) => options.onSuccess?.(result, variables));
          },
        }),
      },
      'react/jsx-runtime': {
        jsx: (type, props) => ({ type, props }),
        jsxs: (type, props) => ({ type, props }),
      },
    },
    '\nexport { EditBookForm };',
    {
      fetch: async (url, options) => {
        requests.push({ url, body: JSON.parse(options.body) });
        return Response.json({ ok: true });
      },
    },
  );
  const render = () => {
    cursor = 0;
    return nodes(
      EditBookForm({
        book: {
          bookId: 2,
          title: 'Book',
          isRecommended: false,
          description: 'Original',
        },
        categories: [],
        onRecommendationChanged: () => {
          changed++;
        },
        onSaved: () =>
          assert.fail('recommendation must not save or close the form'),
      }),
    );
  };
  const description = () =>
    render().find(
      (node) => node.type === 'textarea' && node.props.name === 'description',
    );
  description().props.onChange({ target: { value: 'Unsaved edit' } });
  for (const [label, isRecommended] of [
    ['추천 도서로 지정', true],
    ['추천 해제', false],
  ]) {
    const button = render().find(
      (node) =>
        node.type === 'button' && node.props.children?.includes?.(label),
    );
    assert.ok(button);
    button.props.onClick();
    await pending;
    assert.deepEqual(requests.at(-1), {
      url: '/api/admin/books/recommendation',
      body: { bookId: 2, isRecommended },
    });
    assert.equal(description().props.value, 'Unsaved edit');
  }
  assert.equal(changed, 2);
});
