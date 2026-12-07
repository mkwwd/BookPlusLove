'use client';

import { useState } from 'react';

import { useMutation } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { useRouter } from 'next/navigation';

export async function setFavorite(bookId: number, saved: boolean) {
  const response = await fetch('/api/mypage/favorites', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookId, saved }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? '관심 도서를 변경하지 못했습니다.');
  }
}

export default function FavoriteBookButton({
  bookId,
  initialSaved,
}: {
  bookId: number;
  initialSaved: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const { mutate, isPending, error } = useMutation({
    mutationFn: (value: boolean) => setFavorite(bookId, value),
    onSuccess: (_, value) => {
      setSaved(value);
      router.refresh();
    },
  });

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <button
        type="button"
        aria-pressed={saved}
        aria-label="관심 도서"
        disabled={isPending}
        onClick={() => mutate(!saved)}
        className="inline-flex min-h-11 items-center gap-2 rounded border border-amber-900/25 bg-white/60 px-3 py-2 text-sm font-medium text-red-900 hover:bg-red-50 disabled:opacity-60">
        <Heart
          aria-hidden="true"
          className={saved ? 'size-4 fill-current' : 'size-4'}
        />
        {saved ? '관심 도서 저장됨' : '관심 도서'}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error.message}
        </p>
      )}
    </div>
  );
}
