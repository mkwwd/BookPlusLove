'use client';

import { useState } from 'react';

import { LibraryBig, List } from 'lucide-react';

import MemberBookLink from '@/components/MemberBookLink';
import { loanDay, type ReturnedBook } from '@/lib/mypage';

import styles from './MemberBookshelf.module.css';

const missingTitle = '도서 정보 없음';

export function LoanRecords({ item }: { item: ReturnedBook }) {
  return (
    <>
      <h2>반납 기록</h2>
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
    </>
  );
}

export default function MemberBookshelf({
  history,
  total,
}: {
  history: ReturnedBook[];
  total: number;
}) {
  const [mode, setMode] = useState<'shelf' | 'list'>('shelf');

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
              반납 기록 {total.toLocaleString('ko-KR')}건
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
                className="hover:bg-petal-50 inline-flex min-h-11 items-center gap-1.5 rounded px-2.5 text-sm whitespace-nowrap text-amber-950 aria-pressed:bg-red-900 aria-pressed:text-white">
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
          {history.map((item) => (
            <li key={item.key} className="min-w-0">
              {item.book ? (
                <MemberBookLink
                  view="history"
                  book={item.book}
                  shelf={mode === 'shelf'}
                  records={item.records}
                />
              ) : (
                <details className="p-3 text-sm text-amber-950">
                  <summary>{missingTitle} · 반납 기록 보기</summary>
                  <LoanRecords item={item} />
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
