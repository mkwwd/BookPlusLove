'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { ArrowLeft, ArrowRight, MoveRight } from 'lucide-react';

import { Artwork } from '@/components/BookDetailView';
import detail from '@/components/BookDetailView.module.css';
import BookDialog from '@/components/BookDialog';
import type { BookDetail as Book } from '@/lib/bookDetail';
import { openBook } from '@/lib/bookNavigation';

import s from './shelf.module.css';

export default function BookShelf({
  books,
  recommended,
  favorites,
  canEdit,
}: {
  books: Book[];
  recommended: boolean;
  canEdit?: boolean;
  favorites?: number[] | null;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const kind = recommended ? 'recommended' : 'new-books';
  const label = recommended ? '추천 도서' : '신규 도서';

  function update() {
    const row = track.current!;
    const start = row.scrollLeft < 2;
    const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
    setEdges((previous) =>
      previous.start === start && previous.end === end
        ? previous
        : { start, end },
    );
  }
  useLayoutEffect(() => {
    const resize = new ResizeObserver(update);
    resize.observe(track.current!);
    return () => resize.disconnect();
  }, []);
  function step(direction: number) {
    const row = track.current!;
    row.scrollBy({
      left: direction * row.children[0].getBoundingClientRect().width,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  }

  return (
    <div className={s.shelf} data-new={!recommended}>
      <div className={s.heading}>
        <h2>{label}</h2>
        {!(edges.start && edges.end) && (
          <div>
            <button
              disabled={edges.start}
              aria-label={label + ' 이전'}
              onClick={() => step(-1)}>
              <ArrowLeft />
            </button>
            <button
              disabled={edges.end}
              aria-label={label + ' 다음'}
              onClick={() => step(1)}>
              <ArrowRight />
            </button>
          </div>
        )}
      </div>
      <div className={s.row} ref={track} onScroll={update}>
        {books.map((book) => {
          const source = kind + '-' + book.id;
          return (
            <a
              key={source}
              href={`?book=${source}#${kind}`}
              aria-haspopup="dialog"
              onClick={(event) => openBook(event, source)}>
              <span id={source} className={detail.cover} aria-hidden="true">
                <Artwork book={book} />
              </span>
              <span className={s.caption}>
                <strong>{book.title}</strong>
                <span>{book.author}</span>
                <span>
                  상세보기 <MoveRight size={19} />
                </span>
              </span>
            </a>
          );
        })}
      </div>

      <BookDialog
        books={books}
        kind={kind}
        label={label}
        favorites={favorites}
        canEdit={canEdit}
      />
    </div>
  );
}
