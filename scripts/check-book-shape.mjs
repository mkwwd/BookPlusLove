import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import ts from 'typescript';

const exports = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync('src/components/BookCard.tsx', 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText,
  {
    exports,
    require: (name) =>
      name === 'react/jsx-runtime'
        ? {
            jsx: (type, props) => ({ type, props }),
            jsxs: (type, props) => ({ type, props }),
          }
        : { default: 'a' },
  },
);

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}

test('all shared book covers fit the full image without cropping', () => {
  for (const file of [
    'src/components/BookCard.tsx',
    'src/components/BookSearchResultRow.tsx',
    'src/app/(page)/books/[id]/page.tsx',
  ]) {
    const source = ts.createSourceFile(
      file,
      fs.readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    let images = 0;
    function visit(node, inBook = false) {
      const isBook =
        inBook ||
        (ts.isJsxElement(node) &&
          node.openingElement.tagName.getText(source) === 'BookShape');
      if (
        isBook &&
        ts.isJsxSelfClosingElement(node) &&
        node.tagName.getText(source) === 'img'
      ) {
        images++;
        const attribute = node.attributes.properties.find(
          (item) =>
            ts.isJsxAttribute(item) &&
            item.name.getText(source) === 'className',
        );
        assert.ok(
          attribute?.initializer && ts.isStringLiteral(attribute.initializer),
          file,
        );
        assert.match(attribute.initializer.text, /\bobject-contain\b/, file);
        assert.doesNotMatch(
          attribute.initializer.text,
          /\bobject-cover\b/,
          file,
        );
      }
      ts.forEachChild(node, (child) => visit(child, isBook));
    }
    visit(source);
    assert.ok(images > 0, file);
  }
});

test('shared book keeps its footprint and supplied cover exactly once', () => {
  const cover = {
    type: 'img',
    props: { src: '/cover.jpg', alt: 'Book cover' },
  };
  const tree = exports.BookShape({ children: cover });
  assert.match(tree.props.className, /aspect-\[5\/6\]/);
  assert.match(tree.props.className, /w-full max-w-40 shrink-0/);
  assert.equal(nodes(tree).filter((node) => node === cover).length, 1);
});

test('book has no rotating cover or sweeping glare and respects reduced motion', () => {
  const tree = exports.BookShape({ children: null });
  const classes = nodes(tree)
    .map((node) => node.props?.className ?? '')
    .join(' ');
  assert.doesNotMatch(classes, /rotateY|perspective|skew-x/);
  assert.match(classes, /motion-reduce:transition-none/);
  assert.match(classes, /motion-safe:/);
});

test('card preserves book link, metadata, cover and empty-cover states', () => {
  const book = {
    id: 42,
    title: 'Title',
    author: 'Author',
    coverUrl: '/cover.jpg',
  };
  const tree = exports.BookCard({ book });
  const elements = nodes(tree);
  assert.equal(tree.props.href, '/books/42');
  assert.equal(
    elements.find((node) => node.type === 'img').props.src,
    book.coverUrl,
  );
  assert.ok(
    elements.some(
      (node) =>
        node.props?.title === book.title && node.props?.author === book.author,
    ),
  );
  const empty = nodes(exports.BookCard({ book: { ...book, coverUrl: null } }));
  assert.equal(empty.filter((node) => node.type === 'img').length, 0);
  assert.ok(empty.some((node) => node.type === exports.BookShape));
  assert.ok(
    nodes(exports.BookCardPlaceholder()).some(
      (node) => node.type === exports.BookShape,
    ),
  );
});
