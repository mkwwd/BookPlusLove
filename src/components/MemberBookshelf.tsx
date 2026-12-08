'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { ArrowUpRight, ChevronRight, LibraryBig, List, X } from 'lucide-react';
import Link from 'next/link';

import { BookShape } from '@/components/BookCard';
import { loanDay, type ReturnedBook } from '@/lib/mypage';

import styles from './MemberBookshelf.module.css';

const missingTitle = '도서 정보 없음';

function HistoryDialog({
  item,
  source,
  onClose,
}: {
  item: ReturnedBook;
  source: DOMRect | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const title = item.book?.title ?? missingTitle;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const cover = coverRef.current;
    if (!dialog || !cover) return;
    if (!dialog.open) dialog.showModal();
    if (
      !source ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const target = cover.getBoundingClientRect();
    if (!target.width || !source.width) return;
    const motion = cover.animate(
      [
        {
          transform: `translate(${source.left - target.left}px, ${source.top - target.top}px) scale(${source.width / target.width})`,
        },
        { transform: 'none' },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.72,.25,1)' },
    );
    const reveal = detailsRef.current?.animate(
      [{ opacity: 0.4 }, { opacity: 1 }],
      {
        duration: 240,
        delay: 90,
      },
    );
    return () => {
      motion.cancel();
      reveal?.cancel();
    };
  }, [source]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="member-return-title"
      className={styles.dialog}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialogRef.current?.close();
      }}>
      <div className="flex justify-end px-2 pt-2">
        <button
          type="button"
          autoFocus
          aria-label="반납 기록 닫기"
          onClick={() => dialogRef.current?.close()}
          className="grid size-11 place-items-center rounded text-amber-950 hover:bg-amber-50">
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div className={styles.dialogBody}>
        <div ref={coverRef} aria-hidden="true" className={styles.dialogCover}>
          <BookShape coverUrl={item.book?.coverUrl} title={title}>
            <div className="h-full w-full bg-amber-950" />
          </BookShape>
        </div>
        <div ref={detailsRef} className="min-w-0">
          <h2
            id="member-return-title"
            className="font-serif text-2xl wrap-anywhere text-amber-950">
            {title}
          </h2>
          {item.book?.author && (
            <p className="mt-1 text-sm wrap-anywhere text-amber-800">
              {item.book.author}
            </p>
          )}
          <p className="mt-4 text-sm font-medium text-amber-900">
            {item.records.length}회 대출
          </p>
          <ul className="mt-2 max-h-40 divide-y divide-amber-900/10 overflow-y-auto border-y border-amber-900/10">
            {item.records.map((loan) => (
              <li
                key={loan.id}
                className="grid grid-cols-2 gap-2 py-2 text-sm text-amber-950">
                <span className="grid">
                  <span className="text-xs text-amber-800">대출일</span>
                  <span className="tabular-nums">
                    {loanDay(loan.loanedAt) || '미기록'}
                  </span>
                </span>
                <span className="grid">
                  <span className="text-xs text-amber-800">반납일</span>
                  <span className="tabular-nums">
                    {loanDay(loan.returnedAt ?? '') || '미기록'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {item.book && (
            <Link
              href={`/books/${item.book.id}?from=mypage-history`}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-red-900 hover:underline">
              도서 상세 <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          )}
        </div>
      </div>
    </dialog>
  );
}

export default function MemberBookshelf({
  history,
}: {
  history: ReturnedBook[];
}) {
  const [mode, setMode] = useState<'shelf' | 'list'>('shelf');
  const [selected, setSelected] = useState<{
    item: ReturnedBook;
    source: DOMRect | null;
  } | null>(null);
  const [visible, setVisible] = useState(12);

  return (
    <section aria-labelledby="member-history-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="member-history-heading"
            className="font-serif text-2xl text-amber-950">
            나의 책장
          </h2>
          {history.length > 0 && (
            <p className="mt-1 text-sm text-amber-800">
              반납한 도서 {history.length.toLocaleString('ko-KR')}종
            </p>
          )}
        </div>
        {history.length > 0 && (
          <div
            role="group"
            aria-label="반납 내역 보기 방식"
            className="inline-flex rounded-md border border-amber-900/20 bg-white p-0.5">
            {(
              [
                ['shelf', '책장 보기', LibraryBig],
                ['list', '목록 보기', List],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded px-2.5 text-sm whitespace-nowrap text-amber-950 hover:bg-amber-50 aria-pressed:bg-red-900 aria-pressed:text-white">
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {history.length === 0 && (
        <p className="border-y border-amber-900/15 py-8 text-center text-amber-800">
          아직 반납한 도서가 없어요.
        </p>
      )}
      {history.length > 0 && (
        <ul
          className={
            mode === 'shelf'
              ? styles.shelf
              : 'divide-y divide-amber-900/10 border-y border-amber-900/15 bg-white/65'
          }>
          {history.slice(0, visible).map((item) => {
            const title = item.book?.title ?? missingTitle;
            const count = item.records.length;
            return (
              <li key={item.key} className="min-w-0">
                {mode === 'shelf' ? (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      const source =
                        event.currentTarget
                          .querySelector('[data-shelf-cover]')
                          ?.getBoundingClientRect() ?? null;
                      setSelected({ item, source });
                    }}
                    className={styles.volume}>
                    <div
                      data-shelf-cover
                      aria-hidden="true"
                      className={styles.art}>
                      <BookShape coverUrl={item.book?.coverUrl} title={title}>
                        <span className="block h-full w-full bg-amber-950" />
                      </BookShape>
                    </div>
                    <span className={styles.caption}>
                      <span className="block text-sm font-semibold wrap-anywhere break-keep text-amber-950">
                        {title}
                      </span>
                      {item.book?.author && (
                        <span className="mt-1 block text-xs wrap-anywhere text-amber-800">
                          {item.book.author}
                        </span>
                      )}
                      {count > 1 && (
                        <span className="mt-1 inline-block rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-900">
                          {count}회 대출
                        </span>
                      )}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setSelected({ item, source: null })}
                    className="flex min-h-16 w-full items-center gap-3 px-3 py-3 text-left hover:bg-amber-50 sm:px-4">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium wrap-anywhere break-keep text-amber-950">
                        {title}
                      </span>
                      {item.book?.author && (
                        <span className="block text-sm wrap-anywhere text-amber-800">
                          {item.book.author}
                        </span>
                      )}
                    </span>
                    <span className="grid shrink-0 justify-items-end gap-1 text-xs text-amber-900">
                      <span className="tabular-nums">
                        {loanDay(item.records[0].returnedAt ?? '') ||
                          '반납일 미기록'}
                      </span>
                      <span>{count}회 대출</span>
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-amber-800"
                    />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {visible < history.length && (
        <button
          type="button"
          className="mx-auto mt-4 block min-h-11 rounded border border-amber-900/25 bg-white px-4 text-sm text-amber-950 hover:bg-amber-50"
          onClick={() => setVisible((count) => count + 12)}>
          더 보기
        </button>
      )}
      {selected && (
        <HistoryDialog
          item={selected.item}
          source={selected.source}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
