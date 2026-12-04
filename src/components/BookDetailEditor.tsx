'use client';

import { useState, useTransition } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SquarePen } from 'lucide-react';
import { useRouter } from 'next/navigation';

import {
  EditBookForm,
  type BookCategory,
  type BookRow,
} from '@/components/BookManagementList';
import Modal from '@/components/Modal';
import { categoryGroupLabel } from '@/lib/bookCategory';
import { supabase } from '@/utils/supabase/client';

export default function BookDetailEditor({ books }: { books: BookRow[] }) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [isRefreshing, startTransition] = useTransition();
  const router = useRouter();
  const queryClient = useQueryClient();
  const book = books.find((row) => row.copyId === editingId);
  const {
    data: categories = [],
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: ['book-categories'],
    enabled: editingId !== null,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('book_categories')
        .select('code, label, main_code, book_category_groups(label)')
        .order('code');
      if (error) throw error;
      return data.map((row) => ({
        ...row,
        main_label: categoryGroupLabel(row),
      })) as BookCategory[];
    },
  });

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        disabled={!books.length || isRefreshing}
        title={!books.length ? '등록된 소장본이 없습니다.' : undefined}
        onClick={() => {
          setSaved(false);
          setEditingId(books[0].copyId);
        }}
        className="inline-flex items-center gap-2 rounded border border-red-900/20 bg-white px-4 py-2.5 text-base text-red-900 hover:bg-red-50 disabled:opacity-50">
        <SquarePen aria-hidden="true" className="h-5 w-5" />
        {isRefreshing ? '새로 불러오는 중...' : '도서 정보 수정'}
      </button>
      {saved && (
        <p role="status" className="text-base text-green-800">
          도서 정보가 수정되었습니다.
        </p>
      )}
      {book && (
        <Modal title="도서 정보 수정" onClose={() => setEditingId(null)}>
          {books.length > 1 && (
            <label className="mb-5 block text-base text-amber-950">
              소장본
              <select
                value={editingId ?? ''}
                onChange={(event) => {
                  if (
                    window.confirm(
                      '입력 중인 변경사항은 저장되지 않습니다. 다른 소장본으로 바꿀까요?',
                    )
                  )
                    setEditingId(Number(event.target.value));
                }}
                className="mt-2 block w-full rounded border border-amber-900/20 bg-white px-3 py-2.5">
                {books.map((row) => (
                  <option key={row.copyId} value={row.copyId}>
                    {row.regNo}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isPending ? (
            <p role="status">분류 정보를 불러오는 중...</p>
          ) : error ? (
            <div role="alert" className="text-red-800">
              <p>분류 정보를 불러오지 못했습니다.</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="mt-3 rounded border px-4 py-2">
                다시 시도
              </button>
            </div>
          ) : (
            <EditBookForm
              key={book.copyId}
              book={book}
              categories={categories}
              onRecommendationChanged={() => {
                void queryClient.invalidateQueries({
                  queryKey: ['admin-books'],
                });
                router.refresh();
              }}
              onSaved={() => {
                setEditingId(null);
                setSaved(true);
                void queryClient.invalidateQueries({
                  predicate: ({ queryKey }) =>
                    queryKey[0] === 'admin-books' ||
                    queryKey[0] === 'admin-categories',
                });
                startTransition(() => router.refresh());
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
