'use client';

import { useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import Link from 'next/link';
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
  initialSaved?: boolean | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(initialSaved);
  const [showLogin, setShowLogin] = useState(false);
  const { mutate, isPending, error } = useMutation({
    mutationFn: (value: boolean) => setFavorite(bookId, value),
    onSuccess: (_, value) => {
      setSaved(value);
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] === 'member-list' && queryKey[2] === 'favorites',
      });
      router.refresh();
    },
  });

  return (
    <div>
      <button
        type="button"
        aria-pressed={typeof saved === 'boolean' ? saved : undefined}
        disabled={isPending || saved === null}
        onClick={() =>
          saved === undefined ? setShowLogin(!showLogin) : mutate(!saved)
        }>
        <Heart aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
        {saved ? '관심정보 해제' : '관심정보 등록'}
      </button>
      {showLogin && (
        <p role="status">
          로그인 후 등록할 수 있어요.{' '}
          <Link href={`/login?book=${bookId}`} className="underline">
            로그인
          </Link>
        </p>
      )}
      {(error || saved === null) && (
        <p role="alert">
          {error?.message ?? '관심 도서를 불러오지 못했습니다.'}
        </p>
      )}
    </div>
  );
}
