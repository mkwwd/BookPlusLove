'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { BookShape } from '@/components/BookCard';
import { BookPrint } from '@/components/BookDetailView';
import { openBook } from '@/lib/bookNavigation';
import { loanDay, type MemberBook, type ReturnedBook } from '@/lib/mypage';

import styles from './MemberBookshelf.module.css';

export default function MemberBookLink({
  view,
  book,
  copyKey,
  regNo,
  shelf = false,
  records,
}: {
  view: 'active' | 'history' | 'favorites' | 'donations';
  book: MemberBook | null;
  copyKey?: number;
  regNo?: string | null;
  shelf?: boolean;
  records?: ReturnedBook['records'];
}) {
  if (!book)
    return (
      <div className="min-w-0 text-amber-950">
        도서 정보 없음
        {regNo && <p className="text-sm text-amber-800">{regNo}</p>}
      </div>
    );
  const source = [view, copyKey, book.id]
    .filter((value) => value !== undefined)
    .join('-');
  const returnedAt = records?.[0]?.returnedAt;
  return (
    <Link
      href={`/mypage?view=${view}&book=${source}`}
      prefetch={false}
      aria-haspopup="dialog"
      onClick={(event) => openBook(event, source)}
      className={
        shelf
          ? styles.volume
          : `group flex min-w-0 flex-1 items-center gap-3 sm:gap-4 ${records ? 'hover:bg-petal-50 px-3 py-3 sm:px-4' : ''}`
      }>
      <div
        aria-hidden="true"
        className={shelf ? styles.art : 'w-14 shrink-0 sm:w-[72px]'}>
        <BookShape
          originId={source}
          loading="lazy"
          coverUrl={book.coverUrl}
          title={book.title}>
          <BookPrint book={book} />
        </BookShape>
      </div>
      <div className={shelf ? styles.caption : 'min-w-0 flex-1'}>
        <span
          className={`block font-semibold wrap-anywhere break-keep text-amber-950 group-hover:underline ${shelf ? 'text-sm' : ''}`}>
          {book.title}
        </span>
        <span
          className={`mt-1 flex flex-wrap gap-x-2 wrap-anywhere text-amber-800 ${shelf ? 'justify-center text-xs' : 'text-sm'}`}>
          {book.author && <span>{book.author}</span>}
          {regNo && <span className="tabular-nums">{regNo}</span>}
        </span>
        {shelf && records && records.length > 1 && (
          <span className="mt-1 inline-block rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-900">
            {records.length}회 대출
          </span>
        )}
      </div>
      {!shelf && records && (
        <>
          <span className="grid shrink-0 justify-items-end gap-1 text-xs text-amber-900">
            <span className="tabular-nums">
              {loanDay(returnedAt ?? '') || '반납일 미기록'}
            </span>
            <span>{records.length}회 대출</span>
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 text-amber-800"
          />
        </>
      )}
    </Link>
  );
}
