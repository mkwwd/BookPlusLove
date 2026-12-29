'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { Bookmark, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { BookShape, type BookCardData } from '@/components/BookCard';
import { BookPrint } from '@/components/BookDetailView';
import CatalogDialog, { useCatalogDialog } from '@/components/CatalogDialog';
import { openBook } from '@/lib/bookNavigation';

import styles from './CategoryDisplay.module.css';

type Book = BookCardData & {
  publisher: string | null;
  description: string | null;
  count: number;
};

function Cover({ book, source }: { book: Book; source?: string }) {
  return (
    <BookShape originId={source} title={book.title} coverUrl={book.coverUrl}>
      <BookPrint book={book} />
    </BookShape>
  );
}

function motionAllowed() {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Measure both slots at selection time so the motion follows the responsive layout.
function travel(element: HTMLElement, start: DOMRect, returning: boolean) {
  element.getAnimations().forEach((animation) => animation.cancel());
  const end = element.getBoundingClientRect();
  if (!end.width || !start.width) return;
  const dx = start.left - end.left + (start.width - end.width) / 2;
  const dy = start.top - end.top + (start.height - end.height) / 2;
  const scale = start.width / end.width;
  const lift = Math.min(start.height * 0.44, 44);
  const frames = Array.from({ length: 31 }, (_, i) => {
    const t = i / 30;
    const arc = Math.sin(t * Math.PI);
    const progress = returning ? t : t * t * (3 - 2 * t);
    const x = dx * (1 - progress);
    const y = dy * (1 - progress) - arc * lift;
    const size = scale + (1 - scale) * progress + arc * 0.09;
    return {
      transform: `translate3d(${x}px,${y}px,0) rotate(${arc * (returning ? 5 : -6)}deg) scale(${size})`,
    };
  });
  element.animate(frames, {
    duration: returning ? 540 : 760,
    easing: 'cubic-bezier(.22,.58,.25,1)',
    fill: 'backwards',
  });
}

function useShelfReveal() {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!motionAllowed() || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add(styles.visible);
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    );
    const shelves = root.current!.querySelectorAll('section');
    shelves.forEach((section) => {
      section.classList.add(styles.waiting);
      observer.observe(section);
    });
    return () => {
      observer.disconnect();
      shelves.forEach((section) =>
        section.classList.remove(styles.waiting, styles.visible),
      );
    };
  }, []);
  return root;
}

export default function CategoryDisplay({
  group,
  choice,
  latest,
  popular,
}: {
  group: string;
  choice: Book[];
  latest: Book[];
  popular: Book[];
}) {
  const [index, setIndex] = useState(0);
  const hero = useRef<HTMLDivElement>(null);
  const rack = useRef<HTMLDivElement>(null);
  const shelves = useShelfReveal();
  const movement = useRef<{
    previous: HTMLElement;
    from: DOMRect;
    to: DOMRect;
  } | null>(null);
  function select(next: number) {
    if (index === next) return;
    const previous = rack.current?.children[index];
    const picked = rack.current?.children[next];
    if (
      previous instanceof HTMLElement &&
      picked &&
      hero.current &&
      motionAllowed()
    ) {
      movement.current = {
        previous,
        from: picked.getBoundingClientRect(),
        to: hero.current.getBoundingClientRect(),
      };
    }
    setIndex(next);
  }
  useLayoutEffect(() => {
    const move = movement.current;
    movement.current = null;
    if (!move || !hero.current) return;
    travel(move.previous, move.to, true);
    travel(hero.current, move.from, false);
  }, [index]);
  const dialog = useCatalogDialog('분야별 도서');
  const active = choice[index] ?? choice[0];
  if (!active) return <p>표시할 도서가 없습니다.</p>;
  const trigger = (source: string) => ({
    href: `/books/categories?category=${group}&book=${source}`,
    prefetch: false as const,
    'aria-haspopup': 'dialog' as const,
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) =>
      openBook(event, source),
  });
  const source = 'choice-' + active.id;
  return (
    <>
      <section aria-label="도서관 초이스" className={styles.choice}>
        <div className={styles.heading}>
          <h2 className="mr-auto font-serif text-xl font-bold text-red-900 sm:text-2xl">
            <Bookmark
              fill="currentColor"
              size={22}
              aria-hidden="true"
              className="mr-2 inline-block align-middle"
            />
            도서관 초이스
          </h2>
          <span className="text-sm text-stone-600">
            {index + 1} / {choice.length}
          </span>
          {choice.length > 1 && (
            <>
              <button
                className="rounded-full border border-stone-200 p-2 hover:bg-red-50"
                aria-label="이전 초이스"
                onClick={() =>
                  select((index + choice.length - 1) % choice.length)
                }>
                <ChevronLeft size={17} />
              </button>
              <button
                className="rounded-full border border-stone-200 p-2 hover:bg-red-50"
                aria-label="다음 초이스"
                onClick={() => select((index + 1) % choice.length)}>
                <ChevronRight size={17} />
              </button>
            </>
          )}
        </div>
        <Link {...trigger(source)} className={styles.feature}>
          <div key={active.id} ref={hero} className={styles.hero}>
            <Cover book={active} source={source} />
          </div>
          <div
            key={active.id + '-text'}
            className={styles.info}
            aria-live="polite">
            <h3 className="line-clamp-3 font-serif text-lg font-bold break-keep sm:text-2xl xl:text-3xl">
              {active.title}
            </h3>
            <p className="mt-2 line-clamp-2 text-sm text-stone-600 sm:text-base">
              {[active.author, active.publisher].filter(Boolean).join(' · ')}
            </p>
            {active.description && (
              <p className="mt-5 hidden leading-relaxed text-stone-700 sm:line-clamp-3">
                {active.description}
              </p>
            )}
            <span className="mt-4 flex items-center gap-2 text-sm font-semibold text-red-900">
              상세보기 <ArrowRight size={16} />
            </span>
          </div>
        </Link>
        <div ref={rack} className={styles.rack}>
          {choice.map((book, i) => (
            <button
              key={book.id}
              aria-label={book.title + ' 선택'}
              aria-pressed={i === index}
              onClick={() => select(i)}
              className={styles.volume}>
              <Cover book={book} />
            </button>
          ))}
        </div>
      </section>
      <div ref={shelves}>
        {(
          [
            ['latest', '신규 도서', latest],
            ['popular', '많이 대여한 책', popular],
          ] as const
        ).map(([kind, label, books]) => (
          <section className="mt-10" key={kind}>
            <h2 className="mb-5 border-b border-amber-950/15 pb-3 font-serif text-2xl font-bold">
              {label}
            </h2>
            {!books.length && <p>아직 대출 기록이 없습니다.</p>}
            <div className="flex snap-x gap-4 overflow-x-auto px-1 pt-1 pb-4 sm:grid sm:grid-cols-5">
              {books.map((book, i) => {
                const id = kind + '-' + book.id;
                return (
                  <Link
                    key={id}
                    {...trigger(id)}
                    className="group flex w-[38%] shrink-0 snap-start flex-col items-center text-center sm:w-full">
                    <Cover book={book} source={id} />
                    {kind === 'popular' && (
                      <span className="mt-4 text-sm font-semibold text-red-900">
                        {i + 1}위 · {book.count}회 대출
                      </span>
                    )}
                    <h3 className="mt-3 line-clamp-2 font-bold break-keep group-hover:text-red-900">
                      {book.title}
                    </h3>
                    <p className="mt-1 w-full truncate text-sm text-stone-600">
                      {book.author}
                    </p>
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <CatalogDialog dialog={dialog} />
    </>
  );
}
