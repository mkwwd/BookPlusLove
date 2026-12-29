'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { ArrowLeft } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';

import { BookShape } from '@/components/BookCard';
import BookDetailView, { BookPrint } from '@/components/BookDetailView';
import detail from '@/components/BookDetailView.module.css';
import FavoriteBookButton from '@/components/FavoriteBookButton';
import type { BookDetail as Book } from '@/lib/bookDetail';
import { closeBook } from '@/lib/bookNavigation';
import { formatKoreanPublicationDate } from '@/lib/publicationDate';

const BookDetailEditor = dynamic(() => import('@/components/BookDetailEditor'));

// Keep the cover opaque while the shelf and the detail page crossfade underneath.
function moveCover(
  cover: HTMLElement,
  origin: HTMLElement,
  returning: boolean,
) {
  const from = origin.getBoundingClientRect();
  const to = cover.getBoundingClientRect();
  const dx = from.left + from.width / 2 - to.left - to.width / 2;
  const dy = from.top + from.height / 2 - to.top - to.height / 2;
  const scaleX = from.width / to.width;
  const scaleY = from.height / to.height;
  const lift = Math.min(54, 22 + Math.hypot(dx, dy) * 0.055);
  const frames = Array.from({ length: 25 }, (_, index) => {
    const t = index / 24;
    const arc = Math.sin(t * Math.PI);
    const x = dx * (1 - t);
    const y = dy * (1 - t) - lift * arc;
    const size = (ratio: number) => ratio + (1 - ratio) * t + 0.045 * arc;
    const tilt = Math.sign(dx) * 3 * arc;
    return {
      transform: `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(${size(scaleX)}, ${size(scaleY)})`,
    };
  });
  return cover.animate(returning ? frames.reverse() : frames, {
    duration: returning ? 720 : 850,
    easing: 'cubic-bezier(.36, .02, .2, 1)',
    fill: 'both',
  });
}

export function BookDetails({
  book,
  source,
  records,
  label,
  favorites,
  canEdit,
  returning,
  onReturned,
}: {
  book: Book;
  source: string;
  records?: ReactNode;
  label: string;
  favorites?: number[] | null;
  canEdit?: boolean;
  returning: boolean;
  onReturned: (book: undefined) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cover = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const target = cover.current!;
    const origin = document.getElementById(source);
    modal.showModal();
    if (origin) origin.style.visibility = 'hidden';
    return () => {
      target.getAnimations().forEach((animation) => animation.cancel());
      if (origin) origin.style.visibility = '';
      modal.close();
    };
  }, [source]);

  useLayoutEffect(() => {
    const target = cover.current!;
    const origin = document.getElementById(source);
    if (
      !origin?.offsetWidth ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      if (returning) onReturned(undefined);
      return;
    }
    // Reversing an unfinished flight avoids a jump on a quick Back or Forward.
    const running = target
      .getAnimations()
      .find((a) => a.playState === 'running');
    if (running) running.reverse();
    const flight = running ?? moveCover(target, origin, returning);
    if (returning) flight.onfinish = () => onReturned(undefined);
    return () => {
      flight.onfinish = null;
    };
  }, [source, returning, onReturned]);

  function close() {
    if (!returning) closeBook(source);
  }

  return (
    <dialog
      ref={dialog}
      className={detail.detail}
      data-returning={returning}
      aria-label={book.title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}>
      <BookDetailView
        book={book}
        records={records}
        coverRef={cover}
        cover={
          <BookShape detail coverUrl={book.coverUrl} title={book.title}>
            <BookPrint book={book} />
          </BookShape>
        }
        publicationDate={formatKoreanPublicationDate(book.pubDate)}
        back={
          <button className={detail.back} onClick={close}>
            <ArrowLeft size={20} />
            {label}
            {label === '홈' ? '으로' : '로'}
          </button>
        }
        editor={
          canEdit && (
            <BookDetailEditor
              books={book.copies.map((copy) => ({
                copyId: copy.id,
                regNo: copy.reg_no,
              }))}
            />
          )
        }
        favorite={
          <FavoriteBookButton
            bookId={book.id}
            initialSaved={
              favorites === null ? null : favorites?.includes(book.id)
            }
          />
        }
      />
    </dialog>
  );
}

export default function BookDialog({
  books,
  kind,
  label,
  favorites,
  canEdit,
}: {
  books: Book[];
  kind: 'recommended' | 'new-books' | 'search';
  label: string;
  favorites?: number[] | null;
  canEdit?: boolean;
}) {
  const selected = useSearchParams().get('book');
  const current = books.find((book) => selected === kind + '-' + book.id);
  // The URL can change before the cover reaches its place on the shelf.
  const [displayed, setDisplayed] = useState(current);
  if (current && current !== displayed) setDisplayed(current);

  if (!displayed) return null;
  return (
    <BookDetails
      key={displayed.id}
      book={displayed}
      source={kind + '-' + displayed.id}
      label={label}
      canEdit={canEdit}
      favorites={favorites}
      returning={!current}
      onReturned={setDisplayed}
    />
  );
}
