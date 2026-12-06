'use client';

import { useMutation } from '@tanstack/react-query';
import { Download, LoaderCircle } from 'lucide-react';

export default function BookExportButton() {
  const { mutate, isPending, error } = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/admin/books/export');
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? '엑셀 다운로드에 실패했습니다.');
      }

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download =
        response.headers
          .get('content-disposition')
          ?.match(/filename="([^"]+)"/)?.[1] ?? 'library-books.xlsx';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });

  return (
    <>
      <button
        type="button"
        onClick={() => mutate()}
        disabled={isPending}
        aria-busy={isPending}
        className="inline-flex items-center gap-1.5 rounded border border-amber-900/30 bg-white/40 px-4 py-2.5 text-base font-medium text-amber-950 transition hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 disabled:opacity-60">
        {isPending ? (
          <LoaderCircle
            aria-hidden="true"
            className="h-4 w-4 shrink-0 motion-safe:animate-spin"
          />
        ) : (
          <Download aria-hidden="true" className="h-4 w-4 shrink-0" />
        )}
        전체 도서 엑셀 다운로드
      </button>
      {error && (
        <p role="alert" className="basis-full text-sm text-red-800">
          {error.message}
        </p>
      )}
    </>
  );
}
