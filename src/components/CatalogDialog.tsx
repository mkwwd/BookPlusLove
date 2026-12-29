'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';

import detail from '@/components/BookDetailView.module.css';
import { BookDetails } from '@/components/BookDialog';
import type { BookDetail } from '@/lib/bookDetail';
import { closeBook } from '@/lib/bookNavigation';

type DetailData = {
  book: BookDetail;
  favorites?: number[] | null;
  canEdit: boolean;
};

async function loadDetail(
  id: number,
  signal: AbortSignal,
): Promise<DetailData> {
  const response = await fetch(`/api/books/${id}`, {
    signal,
    cache: 'no-store',
  });
  if (!response.ok)
    throw new Error(
      response.status === 404
        ? '도서를 찾을 수 없어요.'
        : '도서 정보를 불러오지 못했어요.',
    );
  return response.json();
}

// Home and member lists only carry the cover and title. Keep the selected
// query alive until the cover finishes travelling back to its own copy.
export function useCatalogDialog(label: '홈' | '마이페이지' | '분야별 도서') {
  const selected = useSearchParams().get('book');
  const [source, setSource] = useState<string>();
  const pattern =
    label === '홈'
      ? /^home-(?:(?:new|recommended)-)?\d+$/
      : label === '분야별 도서'
        ? /^(choice|latest|popular)-\d+$/
        : /^(active|history|favorites|donations)-(?:\d+-)?\d+$/;
  const current = selected && pattern.test(selected) ? selected : undefined;
  if (current && source !== current) setSource(current);
  const id = Number(source?.split('-').at(-1) ?? 0);
  const { data, error, refetch } = useQuery({
    queryKey: ['book-detail', id],
    enabled: !!source,
    queryFn: ({ signal }) => loadDetail(id, signal),
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  if (source && !current && !data) setSource(undefined);
  return { label, source, current, setSource, data, error, refetch };
}

export function HomeBookDialog() {
  const dialog = useCatalogDialog('홈');
  return <CatalogDialog dialog={dialog} />;
}

export default function CatalogDialog({
  dialog,
  records,
}: {
  dialog: ReturnType<typeof useCatalogDialog>;
  records?: ReactNode;
}) {
  const { label, source, current, setSource, data, error, refetch } = dialog;
  const feedback = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!current || data) return;
    const modal = feedback.current!;
    modal.showModal();
    return () => modal.close();
  }, [current, data]);
  if (!source) return null;
  if (!data) {
    return (
      <dialog
        ref={feedback}
        aria-label="도서 정보"
        onCancel={(event) => {
          event.preventDefault();
          closeBook(source);
        }}
        className={`${error ? '' : detail.pending} m-auto rounded-lg bg-[#fff9f3] px-6 py-5 text-center text-[#25423e] shadow-xl backdrop:bg-black/15`}>
        <p role="status">
          {error?.message ?? '도서 정보를 불러오는 중이에요.'}
        </p>
        <div className="mt-3 flex justify-center gap-5 text-sm text-red-900">
          {error && (
            <button type="button" onClick={() => void refetch()}>
              다시 시도
            </button>
          )}
          <button type="button" onClick={() => closeBook(source)}>
            닫기
          </button>
        </div>
      </dialog>
    );
  }
  return (
    <BookDetails
      key={source}
      {...data}
      source={source}
      label={label}
      records={records}
      returning={!current}
      onReturned={setSource}
    />
  );
}
