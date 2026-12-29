'use client';

import { useCallback, useState, type ReactNode } from 'react';

import Link from 'next/link';

import { BookPrint } from '@/components/BookDetailView';
import { openBook } from '@/lib/bookNavigation';

export interface BookCardData {
  id: number;
  title: string;
  author: string | null;
  coverUrl: string | null;
}

export function BookShape({
  children,
  coverUrl,
  title = '도서',
  loading = 'eager',
  detail = false,
  originId,
}: {
  originId?: string;
  detail?: boolean;
  children?: ReactNode;
  coverUrl?: string | null;
  title?: string;
  loading?: 'lazy' | 'eager';
}) {
  const [coverSize, setCoverSize] = useState<{
    url: string;
    ratio: number;
  } | null>(null);
  const measureCover = useCallback(
    (image: HTMLImageElement | null) => {
      if (coverUrl && image?.naturalWidth && image.naturalHeight) {
        setCoverSize({
          url: coverUrl,
          ratio: image.naturalWidth / image.naturalHeight,
        });
      }
    },
    [coverUrl],
  );
  const [failedCover, setFailedCover] = useState<string | null>(null);
  // The animated detail frame already supplies its own size, spine and shadow.
  if (detail) {
    if (!coverUrl || failedCover === coverUrl) return children ?? null;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={coverUrl}
        alt={`${title} 표지`}
        className="h-full w-full object-cover"
        onError={() => setFailedCover(coverUrl)}
      />
    );
  }
  const slotRatio = 5 / 6;
  const showCover = coverUrl && failedCover !== coverUrl;
  const ratio = showCover
    ? coverSize?.url === coverUrl
      ? coverSize.ratio
      : 2 / 3
    : originId
      ? 2 / 3
      : slotRatio;

  return (
    <div className="group/book relative isolate aspect-[5/6] w-full max-w-40 shrink-0">
      {/* Keep the grid slot fixed while the physical book follows the image ratio. */}
      <div
        id={originId}
        style={{
          width: `${Math.min(1, ratio / slotRatio) * 100}%`,
          height: `${Math.min(1, slotRatio / ratio) * 100}%`,
        }}
        className="absolute bottom-0 left-1/2 -translate-x-1/2 transition-transform duration-300 ease-out motion-safe:group-hover/book:-translate-y-0.5 motion-reduce:transition-none">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 left-[6%] h-2 w-[94%] rounded-[50%] bg-black/20 blur-[5px]"
        />

        {/* A narrow page block gives depth without tinting the supplied cover. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-[3px] -right-1 left-2 rounded-r-[2px] border-r border-black/15 bg-[#f4f3ef] shadow-[1px_0_0_#d6d3cd,2px_0_0_#f4f3ef,3px_1px_0_rgba(38,34,30,0.3)]"
        />

        <div className="absolute inset-0 overflow-hidden rounded-[2px_3px_3px_2px] bg-white shadow-[3px_4px_7px_rgba(25,23,20,0.16),9px_10px_20px_rgba(25,23,20,0.1)]">
          <div className="absolute inset-0">
            {showCover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={coverUrl}
                ref={measureCover}
                onLoad={(event) => measureCover(event.currentTarget)}
                onError={() => setFailedCover(coverUrl)}
                src={coverUrl}
                loading={loading}
                decoding="async"
                alt={`${title} 표지`}
                className="h-full w-full object-contain"
              />
            ) : (
              children
            )}
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-[12%] max-w-5 bg-[linear-gradient(90deg,rgba(0,0,0,0.28)_0%,rgba(255,255,255,0.12)_18%,rgba(0,0,0,0.08)_34%,rgba(0,0,0,0.16)_43%,rgba(255,255,255,0.16)_49%,transparent_65%)]"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),inset_-1px_0_0_rgba(0,0,0,0.12),inset_0_-1px_0_rgba(0,0,0,0.1)]"
          />
        </div>
      </div>
    </div>
  );
}

function BookMeta({
  title,
  author,
}: {
  title: string;
  author?: string | null;
}) {
  return (
    <div className="mt-4 flex w-full max-w-40 flex-col items-center text-center">
      {/* h-12로 세로 중앙 정렬을 유지하면서 break-keep 추가 */}
      <div className="flex h-12 w-full items-center justify-center">
        <p className="line-clamp-2 w-full text-lg leading-tight font-bold break-keep text-amber-950 drop-shadow-[0_1px_1.5px_rgba(70,40,20,0.25)] sm:text-xl">
          {title}
        </p>
      </div>

      <p className="mt-2 h-5 w-full truncate text-base leading-5 font-semibold text-amber-950/60">
        {author ?? '\u00A0'}
      </p>
    </div>
  );
}

export function BookCard({
  book,
  section,
}: {
  book: BookCardData;
  section: 'recommended' | 'new';
}) {
  const source = `home-${section}-${book.id}`;
  return (
    <Link
      prefetch={false}
      href={`/?book=${source}`}
      aria-haspopup="dialog"
      onClick={(event) => openBook(event, source)}
      className="flex flex-col items-center text-center">
      <BookShape
        originId={source}
        loading="lazy"
        coverUrl={book.coverUrl}
        title={book.title}>
        <BookPrint book={book} />
      </BookShape>

      <BookMeta title={book.title} author={book.author} />
    </Link>
  );
}

export function BookCardPlaceholder() {
  return (
    <div className="flex flex-col items-center text-center">
      <BookShape>
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-800 to-amber-950">
          <span
            aria-hidden="true"
            className="text-petal-100/40 font-serif text-5xl font-bold">
            ?
          </span>
        </div>
      </BookShape>

      <BookMeta title="준비중" />
    </div>
  );
}
