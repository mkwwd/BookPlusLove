'use client';

import { useState, type ReactNode, type Ref } from 'react';

import { History, BookOpen, LibraryBig, BookText } from 'lucide-react';

import {
  BOOK_COPY_STATUS_STYLE,
  buildCallNumber,
  LIBRARY_NAME,
} from '@/lib/bookCopy';
import type { BookDetail } from '@/lib/bookDetail';

import s from './BookDetailView.module.css';

export function Artwork({
  book,
  background = false,
}: {
  book: BookDetail;
  background?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (book.coverUrl && !failed)
    return (
      // Catalog images come from multiple publishers, with illustrated fallbacks.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={book.coverUrl} alt="" onError={() => setFailed(true)} />
    );
  return <BookPrint book={book} background={background} />;
}

export function BookPrint({
  book,
  background = false,
}: {
  book: Pick<BookDetail, 'id' | 'title'>;
  background?: boolean;
}) {
  return (
    <span className={s.print} data-design={book.id % 4}>
      <svg
        viewBox="0 0 200 300"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true">
        <circle cx="145" cy="145" r="39" fill="var(--sun)" />
        <path fill="var(--mid)" d="M0 110 Q47 178 84 162 T200 124 V300H0Z" />
        <path fill="var(--deep)" d="M0 230 Q48 184 93 187 T200 143 V300H0Z" />
        <path
          fill="var(--sun)"
          d="M0 286 Q59 243 90 237 T200 182 Q186 218 121 240T48 300H0Z"
        />
        <path fill="var(--mid)" d="M0 225Q30 244 89 261T200 260V300H0Z" />
      </svg>
      {!background && <span>{book.title}</span>}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`${s.badge} ${BOOK_COPY_STATUS_STYLE[status] ?? 'bg-gray-200 text-gray-700'}`}>
      {status}
    </span>
  );
}

function Holdings({
  book,
  callNumber,
}: {
  book: BookDetail;
  callNumber: string;
}) {
  return (
    <>
      <h2>소장 정보</h2>
      <dl className={s.holdings}>
        {book.copies.map((copy) => (
          <div key={copy.id}>
            <dt>
              <strong>등록번호 {copy.reg_no}</strong>
              <span>자료실/서가 {LIBRARY_NAME}</span>
              {callNumber && <span>청구기호 {callNumber}</span>}
            </dt>
            <dd>
              <StatusBadge status={copy.status} />
            </dd>
          </div>
        ))}
      </dl>
      {!book.copies.length && <p>등록된 소장 정보가 없습니다.</p>}
    </>
  );
}

function Overview({
  book,
  callNumber,
  publicationDate,
}: {
  book: BookDetail;
  callNumber: string;
  publicationDate: string;
}) {
  const facts = [
    ['발행일', publicationDate],
    ['출판사', book.publisher],
    ['청구기호', callNumber],
    ['ISBN', book.isbn],
    ['쪽수', book.page && `${book.page}쪽`],
    ['정가', book.price && `${book.price}원`],
  ].filter(([, value]) => value);
  const available = book.copies.filter(
    (copy) => copy.status === '대여가능',
  ).length;
  const statuses = available
    ? ['대여가능']
    : [...new Set(book.copies.map((copy) => copy.status))];
  return (
    <>
      <h1>{book.title}</h1>
      {book.author && <p className={s.author}>{book.author}</p>}
      <dl className={s.facts}>
        {book.categoryLabel && (
          <div className={s.category}>
            <dt>분류</dt>
            <dd>{book.categoryLabel}</dd>
          </div>
        )}
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div className={s.availability}>
          <dt>소장 정보</dt>
          <dd>
            {book.copies.length ? `${book.copies.length}권` : '소장본 없음'}
            {statuses.map((status) => (
              <StatusBadge key={status} status={status} />
            ))}
          </dd>
        </div>
      </dl>
      {book.aladinItemId != null && (
        <p className={s.credit}>
          정보제공: 알라딘 ·{' '}
          <a
            href={`https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=${book.aladinItemId}&partner=openAPI`}
            target="_blank"
            rel="noopener noreferrer">
            상품 페이지 보기
          </a>
        </p>
      )}
    </>
  );
}

type Panel = 'overview' | 'holdings' | 'summary' | 'records';

export default function BookDetailView({
  book,
  back,
  favorite,
  records,
  editor,
  coverRef,
  cover,
  publicationDate,
}: {
  book: BookDetail;
  back: ReactNode;
  favorite: ReactNode;
  records?: ReactNode;
  editor?: ReactNode;
  coverRef?: Ref<HTMLDivElement>;
  cover?: ReactNode;
  publicationDate: string;
}) {
  const [panel, setPanel] = useState<Panel>('overview');
  const callNumber = buildCallNumber(book.categoryCode, book.authorCode);
  const summary = book.description?.trim();
  return (
    <>
      <div className={s.backdrop} aria-hidden="true">
        <Artwork book={book} background />
      </div>
      {back}
      {editor && <div className={s.editor}>{editor}</div>}
      <div className={s.spread}>
        <div className={s.paper}>
          <div ref={coverRef} className={s.cover} aria-hidden="true">
            {cover ?? <Artwork book={book} />}
          </div>
          <div className={s.text} aria-live="polite">
            {panel === 'records' && records ? (
              records
            ) : panel === 'holdings' ? (
              <Holdings book={book} callNumber={callNumber} />
            ) : panel === 'summary' && summary ? (
              <>
                <h2>줄거리</h2>
                <p className={s.description} tabIndex={0}>
                  {summary}
                </p>
              </>
            ) : (
              <Overview
                book={book}
                callNumber={callNumber}
                publicationDate={publicationDate}
              />
            )}
          </div>
          <div className={s.actions}>
            {favorite}
            <button
              type="button"
              aria-pressed={panel === 'overview'}
              onClick={() => setPanel('overview')}>
              <BookText aria-hidden="true" />
              도서 정보
            </button>
            <button
              type="button"
              aria-pressed={panel === 'holdings'}
              onClick={() => setPanel('holdings')}>
              <LibraryBig aria-hidden="true" />
              소장 정보
            </button>
            {records && (
              <button
                type="button"
                aria-pressed={panel === 'records'}
                onClick={() => setPanel('records')}>
                <History aria-hidden="true" />
                반납 기록
              </button>
            )}
            {summary && (
              <button
                type="button"
                aria-pressed={panel === 'summary'}
                onClick={() => setPanel('summary')}>
                <BookOpen aria-hidden="true" />
                줄거리
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
