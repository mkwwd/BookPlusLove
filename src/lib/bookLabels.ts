import JsBarcode from 'jsbarcode';

export const A4 = { width: 210, height: 297 };

export interface LabelLayout {
  width: number;
  height: number;
  left: number;
  top: number;
  gapX: number;
  gapY: number;
  columns: number;
  rows: number;
}

export const DEFAULT_LABEL_PRESET = {
  barcode: 'barcode40',
  category: 'category48',
} as const;

export const LABEL_PRESETS = {
  barcode40: {
    width: 47,
    height: 26.85,
    left: 8,
    top: 18,
    gapX: 3,
    gapY: 0,
    columns: 4,
    rows: 10,
  },
  category48: {
    width: 26,
    height: 28.7,
    left: 16.5,
    top: 14.5,
    gapX: 4,
    gapY: 4,
    columns: 6,
    rows: 8,
  },
  // Manufacturer specifications for CL941 and CL978, in millimeters.
  '941': {
    width: 49,
    height: 25.18,
    left: 7,
    top: 9,
    gapX: 0,
    gapY: 0,
    columns: 4,
    rows: 11,
  },
  '978': {
    width: 25,
    height: 30,
    left: 10,
    top: 11,
    gapX: 2.5,
    gapY: 5,
    columns: 7,
    rows: 8,
  },
} satisfies Record<string, LabelLayout>;

export function fitsLabelSheet(layout: LabelLayout): boolean {
  const { width, height, left, top, gapX, gapY, columns, rows } = layout;
  if (
    !Object.values(layout).every(
      (value) => Number.isFinite(value) && value >= 0,
    ) ||
    width < 10 ||
    height < 10 ||
    !Number.isInteger(columns) ||
    columns < 1 ||
    !Number.isInteger(rows) ||
    rows < 1
  ) {
    return false;
  }
  return (
    left + columns * width + (columns - 1) * gapX <= A4.width + 0.000001 &&
    top + rows * height + (rows - 1) * gapY <= A4.height + 0.000001
  );
}

export function paginateLabels<T>(
  items: T[],
  capacity: number,
  startSlot: number,
): (T | null)[][] {
  if (!items.length) return [];
  const slots = [...Array<null>(startSlot - 1).fill(null), ...items];
  const pages: (T | null)[][] = [];
  for (let i = 0; i < slots.length; i += capacity) {
    pages.push(slots.slice(i, i + capacity));
  }
  return pages;
}

export function encodeBookBarcode(regNo: string): string {
  const output: { encodings?: { data: string }[] } = {};
  JsBarcode(output, regNo, { format: 'CODE128', displayValue: false });
  return (
    '0000000000' +
    output.encodings!.map(({ data }) => data).join('') +
    '0000000000'
  );
}
