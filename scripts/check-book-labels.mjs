import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

import ts from 'typescript';

const require = createRequire(import.meta.url);
const { BitArray, Code128Reader } = createRequire(
  require.resolve('@zxing/browser'),
)('@zxing/library');
const { outputText } = ts.transpileModule(
  fs.readFileSync('src/lib/bookLabels.ts', 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  },
);
const exports = {};
Function('require', 'exports', outputText)(require, exports);
const { LABEL_PRESETS, fitsLabelSheet, paginateLabels, encodeBookBarcode } =
  exports;

test('library labels use 40 barcode or 48 category slots and continue on the next sheet', () => {
  for (const [kind, width, height, columns, rows] of [
    ['barcode', 47, 26.85, 4, 10],
    ['category', 26, 28.7, 6, 8],
  ]) {
    const layout = LABEL_PRESETS[exports.DEFAULT_LABEL_PRESET[kind]];
    assert.deepEqual(
      [layout.width, layout.height, layout.columns, layout.rows],
      [width, height, columns, rows],
    );
    const capacity = columns * rows;
    const books = Array.from({ length: capacity + 1 }, (_, i) => i + 1);
    const pages = paginateLabels(books, capacity, 1);
    assert.equal(pages[0].length, capacity);
    assert.deepEqual(pages[1], [capacity + 1]);
    assert.deepEqual(paginateLabels([1, 2], capacity, capacity)[1], [2]);
  }
});

test('barcode grid starts at 8 × 18 mm and keeps the 26.85 mm row pitch', () => {
  const { left, top, gapX, gapY, width, height, columns, rows } =
    LABEL_PRESETS.barcode40;
  assert.deepEqual([left, top, gapX, gapY], [8, 18, 3, 0]);
  assert.equal(left + columns * width + (columns - 1) * gapX, 205);
  const bottom = exports.A4.height - (top + rows * height + (rows - 1) * gapY);
  assert.equal(bottom, 10.5);
});

test('category labels keep all four measured A4 margins', () => {
  const { left, top, gapX, gapY, width, height, columns, rows } =
    LABEL_PRESETS.category48;
  assert.deepEqual([left, top], [16.5, 14.5]);
  const right =
    exports.A4.width - (left + columns * width + (columns - 1) * gapX);
  const bottom = exports.A4.height - (top + rows * height + (rows - 1) * gapY);
  assert.equal(gapX, 4);
  assert.equal(right, 17.5);
  assert.equal(gapY, 4);
  assert.ok(Math.abs(bottom - 24.9) < 0.000001);
});

test('A4 presets preserve the manufacturer dimensions, margins and pitch', () => {
  assert.deepEqual(LABEL_PRESETS['941'], {
    width: 49,
    height: 25.18,
    left: 7,
    top: 9,
    gapX: 0,
    gapY: 0,
    columns: 4,
    rows: 11,
  });
  assert.deepEqual(LABEL_PRESETS['978'], {
    width: 25,
    height: 30,
    left: 10,
    top: 11,
    gapX: 2.5,
    gapY: 5,
    columns: 7,
    rows: 8,
  });
  for (const preset of Object.values(LABEL_PRESETS)) {
    assert.equal(fitsLabelSheet(preset), true);
  }
});

test('custom grids must fit A4 and reject invalid numbers and fractional rows', () => {
  const preset = LABEL_PRESETS['941'];
  assert.equal(
    fitsLabelSheet({ ...preset, width: 45, height: 26, columns: 4, rows: 10 }),
    true,
  );
  for (const change of [
    { width: 60 },
    { height: 30 },
    { rows: 10.5 },
    { columns: 0 },
    { left: -1 },
    { gapY: NaN },
    { height: Infinity },
    { width: 0 },
  ]) {
    assert.equal(fitsLabelSheet({ ...preset, ...change }), false);
  }
});

test('unused slots apply only to the first sheet without dropping any selected copy', () => {
  assert.deepEqual(paginateLabels([1, 2, 3, 4], 3, 3), [
    [null, null, 1],
    [2, 3, 4],
  ]);
  assert.deepEqual(paginateLabels([1, 2, 3], 3, 1), [[1, 2, 3]]);
  assert.deepEqual(paginateLabels([], 44, 10), []);
});

test('Code 128 round-trips a registration number through the existing scanner library', () => {
  const bits = encodeBookBarcode('MB001027');
  assert.ok(bits.startsWith('0000000000') && bits.endsWith('0000000000'));
  const row = new BitArray(bits.length * 3);
  for (const [i, bit] of Array.from(bits).entries()) {
    if (bit === '1') row.setRange(i * 3, (i + 1) * 3);
  }
  assert.equal(
    new Code128Reader().decodeRow(0, row, null).getText(),
    'MB001027',
  );
});
