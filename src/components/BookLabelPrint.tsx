'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Printer, X } from 'lucide-react';
import { createPortal } from 'react-dom';

import type { BookRow } from '@/components/BookManagementList';
import { LIBRARY_NAME } from '@/lib/bookCopy';
import {
  encodeBookBarcode,
  fitsLabelSheet,
  LABEL_PRESETS,
  paginateLabels,
  type LabelLayout,
} from '@/lib/bookLabels';
import { categoryColor } from '@/lib/categoryColor';
import { isValidRegNo } from '@/lib/regNo';

import styles from './BookLabelPrint.module.css';

type LabelKind = 'barcode' | 'category';
type Preset = keyof typeof LABEL_PRESETS | 'custom';
const PRESET_FOR = { barcode: '941', category: '978' } as const;
const SETTINGS = [
  ['width', '라벨 너비'],
  ['height', '라벨 높이'],
  ['left', '왼쪽 여백'],
  ['top', '위쪽 여백'],
  ['gapX', '가로 간격'],
  ['gapY', '세로 간격'],
  ['columns', '가로 칸 수'],
  ['rows', '세로 칸 수'],
] as const satisfies readonly (readonly [keyof LabelLayout, string])[];

function Barcode({ bits }: { bits: string }) {
  const path = Array.from(
    bits.matchAll(/1+/g),
    (bar) => `M${bar.index} 0h${bar[0].length}v10h-${bar[0].length}z`,
  ).join('');
  return (
    <svg
      aria-hidden="true"
      className={styles.bars}
      viewBox={`0 0 ${bits.length} 10`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges">
      <path d={path} fill="black" />
    </svg>
  );
}

function CategoryBand({
  code,
  color,
}: {
  code: string;
  color?: string | null;
}) {
  const backgroundColor = categoryColor(code, color);
  const linear = (index: number) => {
    const value = parseInt(backgroundColor.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
  return (
    <strong
      style={{ backgroundColor, color: luminance > 0.179 ? '#000' : '#fff' }}>
      {code || '-'}
    </strong>
  );
}

function Sheets({
  pages,
  layout,
  kind,
  barcodes,
  colors,
}: {
  pages: (BookRow | null)[][];
  layout: LabelLayout;
  kind: LabelKind;
  barcodes: Map<number, string>;
  colors: Record<string, string | null>;
}) {
  const { width, height, left, top, gapX, gapY, columns } = layout;
  return pages.map((page, index) => (
    <section
      key={index}
      aria-label={`A4 ${index + 1}장`}
      className={styles.sheet}>
      <div
        className={styles.grid}
        style={{
          left: `${left}mm`,
          top: `${top}mm`,
          gridTemplateColumns: `repeat(${columns}, ${width}mm)`,
          gridAutoRows: `${height}mm`,
          gap: `${gapY}mm ${gapX}mm`,
        }}>
        {page.map((book, slot) =>
          book ? (
            <div key={book.copyId} className={styles.label}>
              {kind === 'barcode' ? (
                <div className={styles.barcode}>
                  <span>{LIBRARY_NAME}</span>
                  <Barcode bits={barcodes.get(book.copyId)!} />
                  <span>{book.regNo}</span>
                </div>
              ) : (
                <div className={styles.category}>
                  <CategoryBand
                    code={book.categoryMain ?? ''}
                    color={colors[book.categoryMain ?? '']}
                  />
                  <div className={styles.codes}>
                    <span>{book.categoryCode ?? '-'}</span>
                    <span>{book.authorCode ?? '-'}</span>
                  </div>
                  <span className={styles.registration}>{book.regNo}</span>
                </div>
              )}
            </div>
          ) : (
            <div
              key={`empty-${slot}`}
              className={styles.empty}
              aria-hidden="true"
            />
          ),
        )}
      </div>
    </section>
  ));
}

export default function BookLabelPrint({
  books,
  onClose,
}: {
  books: BookRow[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [kind, setKind] = useState<LabelKind>('barcode');
  const [preset, setPreset] = useState<Preset>('941');
  const [custom, setCustom] = useState<LabelLayout>(LABEL_PRESETS['941']);
  const [startSlot, setStartSlot] = useState(1);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const { data: colors = {} } = useQuery({
    queryKey: ['admin-categories', 'label-colors'],
    enabled: kind === 'category',
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/admin/category-groups', { signal });
      if (!response.ok) throw new Error('분류 색상을 불러오지 못했습니다.');
      const result: { items: { code: string; color: string | null }[] } =
        await response.json();
      return Object.fromEntries(
        result.items.map(({ code, color }) => [code, color]),
      );
    },
  });

  const layout = preset === 'custom' ? custom : LABEL_PRESETS[preset];
  const capacity = layout.rows * layout.columns;
  const layoutValid = fitsLabelSheet(layout);
  const slotValid =
    Number.isInteger(startSlot) && startSlot >= 1 && startSlot <= capacity;
  const invalidBook =
    kind === 'barcode'
      ? books.find((book) => !isValidRegNo(book.regNo))
      : undefined;
  const barcodes = useMemo(
    () =>
      kind === 'barcode' && !invalidBook
        ? new Map(
            books.map((book) => [
              book.copyId,
              encodeBookBarcode(book.regNo.trim()),
            ]),
          )
        : new Map<number, string>(),
    [books, kind, invalidBook],
  );
  const error = !layoutValid
    ? '라벨 크기, 칸 수, 여백과 간격이 A4 용지에 맞는지 확인해주세요.'
    : !slotValid
      ? `시작 칸은 1~${capacity} 사이로 입력해주세요.`
      : invalidBook
        ? `${invalidBook.title}: 등록번호를 확인해주세요.`
        : null;
  const pages = error ? [] : paginateLabels(books, capacity, startSlot);
  const sheets = (
    <Sheets
      pages={pages}
      layout={layout}
      kind={kind}
      barcodes={barcodes}
      colors={colors}
    />
  );
  const inputClass =
    'min-h-10 w-full min-w-0 rounded border border-amber-900/30 bg-white px-2 text-base text-amber-950';

  return (
    <>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={onClose}
        className={styles.dialog}>
        <div className="flex items-center justify-between gap-4 border-b border-amber-900/15 px-4 py-3 sm:px-6">
          <h2 id={titleId} className="font-serif text-2xl text-amber-950">
            도서 라벨 인쇄
          </h2>
          <button
            type="button"
            aria-label="닫기"
            title="닫기"
            onClick={() => dialog.current?.close()}
            className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded text-amber-950 hover:bg-amber-50">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 px-4 py-4 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-[1fr_1.6fr_0.8fr]">
            <label className="grid min-w-0 gap-1 text-sm text-amber-950">
              라벨 종류
              <select
                value={kind}
                className={inputClass}
                onChange={(event) => {
                  const next = event.target.value as LabelKind;
                  setKind(next);
                  setPreset(PRESET_FOR[next]);
                  setStartSlot(1);
                }}>
                <option value="barcode">바코드 라벨</option>
                <option value="category">분류 라벨</option>
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm text-amber-950">
              A4 라벨지 규격
              <select
                value={preset}
                className={inputClass}
                onChange={(event) => {
                  const next = event.target.value as Preset;
                  if (next === 'custom') setCustom(layout);
                  setPreset(next);
                  setStartSlot(1);
                }}>
                <option value="941">941 · 49 × 25.18 mm</option>
                <option value="978">978 · 25 × 30 mm</option>
                <option value="custom">직접 지정</option>
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm text-amber-950">
              시작 칸
              <input
                type="number"
                min={1}
                max={layoutValid ? capacity : undefined}
                step={1}
                value={Number.isNaN(startSlot) ? '' : startSlot}
                className={inputClass}
                onChange={(event) => setStartSlot(event.target.valueAsNumber)}
              />
            </label>
          </div>
          {preset === 'custom' && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {SETTINGS.map(([key, label]) => {
                const count = key === 'columns' || key === 'rows';
                return (
                  <label
                    key={key}
                    className="grid min-w-0 gap-1 text-sm text-amber-950">
                    {label}
                    {count ? '' : ' (mm)'}
                    <input
                      type="number"
                      min={
                        count ? 1 : key === 'width' || key === 'height' ? 10 : 0
                      }
                      step={count ? 1 : 'any'}
                      value={Number.isNaN(custom[key]) ? '' : custom[key]}
                      className={inputClass}
                      onChange={(event) => {
                        const value = event.target.valueAsNumber;
                        setCustom((prev) => ({ ...prev, [key]: value }));
                      }}
                    />
                  </label>
                );
              })}
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-800">
              {error}
            </p>
          )}
          {!error && (
            <div className={styles.preview} aria-label="인쇄 미리보기">
              {sheets}
            </div>
          )}
        </div>
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-amber-900/15 bg-white px-4 py-3 sm:px-6">
          <div className="text-sm text-amber-950">
            <p>
              {books.length}권 · A4 {pages.length}장
            </p>
            <p>인쇄 배율 100% · 머리글 및 바닥글 끄기</p>
          </div>
          <button
            type="button"
            disabled={pages.length === 0}
            onClick={() => window.print()}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded bg-red-900 px-5 py-2.5 text-white hover:bg-red-800 disabled:opacity-50">
            <Printer aria-hidden="true" className="h-4 w-4" />
            인쇄
          </button>
        </div>
      </dialog>
      {createPortal(
        <div className={styles.printRoot} aria-hidden="true">
          <style>{'@page { size: A4 portrait; margin: 0; }'}</style>
          {sheets}
        </div>,
        document.body,
      )}
    </>
  );
}
