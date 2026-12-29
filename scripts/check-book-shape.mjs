import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import ts from 'typescript';

const exports = {};
let states = [];
let cursor = 0;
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
      name === 'react'
        ? {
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
            useCallback: (callback) => callback,
          }
        : name === 'react/jsx-runtime'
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

test('all book views delegate cover rendering to the shared shape', () => {
  for (const file of [
    'src/components/BookCard.tsx',
    'src/components/BookSearchResultRow.tsx',
    'src/components/BookDialog.tsx',
    'src/components/MemberBookLink.tsx',
  ]) {
    const source = ts.createSourceFile(
      file,
      fs.readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    let covers = 0;
    function visit(node) {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        node.tagName.getText(source) === 'BookShape'
      ) {
        if (
          node.attributes.properties.some(
            (item) =>
              ts.isJsxAttribute(item) &&
              item.name.getText(source) === 'coverUrl',
          )
        )
          covers++;
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    assert.ok(covers > 0, file);
  }
});

test('frame fits portrait, square, landscape and cached covers without letterboxing', () => {
  states = [];
  const props = { coverUrl: '/cover.jpg', title: 'Book' };
  const render = (input = props) => {
    cursor = 0;
    return exports.BookShape(input);
  };
  for (const [width, height] of [
    [363, 533],
    [800, 800],
    [1200, 600],
  ]) {
    const image = nodes(render()).find((node) => node.type === 'img');
    assert.ok(image);
    assert.match(image.props.className, /object-contain/);
    image.props.onLoad({
      currentTarget: { naturalWidth: width, naturalHeight: height },
    });
    const frame = nodes(render()).find((node) => node.props?.style?.width);
    const w = parseFloat(frame.props.style.width);
    const h = parseFloat(frame.props.style.height);
    assert.ok(Math.abs((w / h) * (5 / 6) - width / height) < 0.000001);
    assert.ok(w <= 100 && h <= 100);
  }
  const nextProps = { ...props, coverUrl: '/new.jpg' };
  nodes(render(nextProps))
    .find((node) => node.type === 'img')
    .props.ref({ naturalWidth: 400, naturalHeight: 600 });
  const frame = nodes(render(nextProps)).find(
    (node) => node.props?.style?.width,
  );
  assert.equal(parseFloat(frame.props.style.height), 100);
  assert.equal(parseFloat(frame.props.style.width), 80);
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
  const tree = exports.BookCard({ book, section: 'recommended' });
  const elements = nodes(tree);
  assert.equal(tree.props.href, '/?book=home-recommended-42');
  assert.equal(
    elements.find((node) => node.type === exports.BookShape).props.coverUrl,
    book.coverUrl,
  );
  assert.ok(
    elements.some(
      (node) =>
        node.props?.title === book.title && node.props?.author === book.author,
    ),
  );
  const empty = nodes(
    exports.BookCard({ book: { ...book, coverUrl: null }, section: 'new' }),
  );
  assert.equal(empty.filter((node) => node.type === 'img').length, 0);
  assert.ok(empty.some((node) => node.type === exports.BookShape));
  assert.ok(
    nodes(exports.BookCardPlaceholder()).some(
      (node) => node.type === exports.BookShape,
    ),
  );
});
