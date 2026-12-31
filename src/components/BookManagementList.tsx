'use client';

import { useEffect, useState, type ReactNode } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownWideNarrow,
  Check,
  Printer,
  Search,
  SquarePen,
  Star,
  Trash2,
  X,
} from 'lucide-react';

import BookLabelPrint from '@/components/BookLabelPrint';
import CoverInput from '@/components/CoverInput';
import IsbnCompareModal, {
  fetchIsbnLookup,
  type IsbnLookupResponse,
  type LookupFieldKey,
} from '@/components/IsbnCompareModal';
import { ListSkeleton } from '@/components/LoadingSkeleton';
import Modal from '@/components/Modal';
import { useHorizontalWheel } from '@/hooks/useHorizontalWheel';
import { generateAuthorCode } from '@/lib/authorCode';
import { categoryGroupLabel } from '@/lib/bookCategory';
import { BOOK_COPY_STATUS_STYLE } from '@/lib/bookCopy';
import { isValidIsbn, looksLikeIsbn } from '@/lib/isbn';
import { formatPublicationDate } from '@/lib/publicationDate';
import { isValidRegNo, normalizeRegNoInput } from '@/lib/regNo';
import { supabase } from '@/utils/supabase/client';

const LOOKUP_FIELDS: LookupFieldKey[] = [
  'title',
  'author',
  'publisher',
  'page',
  'price',
  'pubDate',
  'volume',
  'coverUrl',
  'description',
];

const STATUS_OPTIONS = ['대여가능', '대여중', '분실', '폐기'];

export interface BookCategory {
  code: string;
  label: string;
  main_code: string;
  main_label: string;
}

export interface BookRow {
  copyId: number;
  bookId: number | null;
  regNo: string;
  status: string;
  donorName: string | null;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  coverUrl: string | null;
  page: string | null;
  price: string | null;
  pubDate: string | null;
  authorCode: string | null;
  isRecommended: boolean;
  categoryCode: string | null;
  categoryMain?: string | null;
}

interface EditableBook extends BookRow {
  description: string | null;
  volume: string | null;
  seriesTitle: string | null;
  aladinItemId: number | null;
}

interface BookListResponse {
  books: BookRow[];
  total: number;
  page: number;
  pageSize: number;
}

async function updateRecommendation(values: {
  bookId: number | null;
  isRecommended: boolean;
}) {
  const response = await fetch('/api/admin/books/recommendation', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(values),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? '추천 상태를 변경하지 못했습니다.');
  }
}

function useBookCategories() {
  return useQuery({
    queryKey: ['book-categories'],
    staleTime: 30_000,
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
}

interface EditOptions {
  onSaved: () => void;
  onRecommendationChanged?: () => void;
  onDelete?: () => void;
  isDeleting?: boolean;
}

export function EditBookForm({
  copyId,
  ...options
}: EditOptions & { copyId: number }) {
  const categories = useBookCategories();
  const { data, error, refetch } = useQuery({
    queryKey: ['admin-book-edit', copyId],
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }): Promise<EditableBook> => {
      const res = await fetch(`/api/admin/books/${copyId}`, { signal });
      if (!res.ok) throw new Error('도서 정보를 불러오지 못했습니다.');
      return res.json();
    },
  });
  if (error || categories.error)
    return (
      <div role="alert">
        도서 또는 분류 정보를 불러오지 못했습니다.{' '}
        <button
          type="button"
          onClick={() => void (error ? refetch() : categories.refetch())}>
          다시 시도
        </button>
      </div>
    );
  if (!data || !categories.data)
    return <p role="status">도서 정보를 불러오는 중...</p>;
  return (
    <LoadedEditBookForm
      categories={categories.data}
      key={copyId}
      book={data}
      {...options}
    />
  );
}

function LoadedEditBookForm({
  book,
  categories,
  onSaved,
  onRecommendationChanged,
  onDelete,
  isDeleting = false,
}: EditOptions & { book: EditableBook; categories: BookCategory[] }) {
  const [title, setTitle] = useState(book.title);
  const [isbn, setIsbn] = useState(book.isbn ?? '');
  const [author, setAuthor] = useState(book.author ?? '');
  const [publisher, setPublisher] = useState(book.publisher ?? '');
  const [coverUrl, setCoverUrl] = useState(book.coverUrl ?? '');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');
  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    };
  }, [coverPreview]);
  const [page, setPage] = useState(book.page ?? '');
  const [price, setPrice] = useState(book.price ?? '');
  const [pubDate, setPubDate] = useState(formatPublicationDate(book.pubDate));
  const [volume, setVolume] = useState(book.volume ?? '');
  const [seriesTitle, setSeriesTitle] = useState(book.seriesTitle ?? '');
  const [description, setDescription] = useState(book.description ?? '');
  const [authorCode, setAuthorCode] = useState(book.authorCode ?? '');
  const [categoryMain, setCategoryMain] = useState(book.categoryMain ?? '');
  const [category, setCategory] = useState(book.categoryCode ?? '');
  const [donorName, setDonorName] = useState(book.donorName ?? '');
  const [regNo, setRegNo] = useState(book.regNo);
  const [status, setStatus] = useState(book.status);
  const [isRecommended, setIsRecommended] = useState(book.isRecommended);
  const {
    mutate: changeRecommendation,
    isPending: isChangingRecommendation,
    error: recommendationError,
  } = useMutation({
    mutationFn: updateRecommendation,
    onSuccess: (_, { isRecommended }) => {
      setIsRecommended(isRecommended);
      onRecommendationChanged?.();
    },
  });
  const [formError, setFormError] = useState<string | null>(null);

  const [isbnLookupError, setIsbnLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<IsbnLookupResponse | null>(
    null,
  );

  const mainOptions = Array.from(
    new Map(categories.map((c) => [c.main_code, c.main_label])).entries(),
  );

  const { mutate: lookupIsbn, isPending: isLookingUpIsbn } = useMutation({
    mutationFn: fetchIsbnLookup,
    onSuccess: (result) => setLookupResult(result),
    onError: (err: Error) => setIsbnLookupError(err.message),
  });

  const handleIsbnLookup = () => {
    const trimmed = isbn.trim();
    if (!trimmed || isLookingUpIsbn) return;
    if (!looksLikeIsbn(trimmed)) {
      setIsbnLookupError(`"${trimmed}"은(는) ISBN 형식이 아닙니다.`);
      return;
    }
    setIsbnLookupError(null);
    lookupIsbn(trimmed);
  };

  const handleApplyLookup = (
    values: Partial<Record<LookupFieldKey, string>>,
  ) => {
    if (values.title !== undefined) setTitle(values.title);
    if (values.author !== undefined) setAuthor(values.author);
    if (values.publisher !== undefined) setPublisher(values.publisher);
    if (values.page !== undefined) setPage(values.page);
    if (values.price !== undefined) setPrice(values.price);
    if (values.pubDate !== undefined)
      setPubDate(formatPublicationDate(values.pubDate));
    if (values.volume !== undefined) setVolume(values.volume);
    if (values.description !== undefined) setDescription(values.description);
    if (values.coverUrl !== undefined) {
      setCoverUrl(values.coverUrl);
      if (coverFile) {
        setCoverFile(null);
        setCoverPreview('');
      }
    }

    setLookupResult(null);
  };

  const {
    mutate: save,
    isPending: isSaving,
    error: saveError,
  } = useMutation({
    mutationFn: async () => {
      let finalCoverUrl = coverUrl;
      if (coverFile) {
        const formData = new FormData();
        formData.append('file', coverFile);
        const coverRes = await fetch('/api/admin/books/cover', {
          method: 'POST',
          body: formData,
        });
        const coverBody = await coverRes.json();
        if (!coverRes.ok) {
          throw new Error(coverBody.error ?? '표지 업로드에 실패했습니다.');
        }
        finalCoverUrl = coverBody.url;
      }

      const res = await fetch(`/api/admin/books/${book.copyId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          isbn,
          author,
          publisher,
          coverUrl: finalCoverUrl,
          page,
          price,
          pubDate,
          volume,
          seriesTitle,
          description,
          authorCode,
          category,
          donorName,
          regNo,
          status,
          aladinItemId: book.aladinItemId,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(
          [
            body.error ?? '수정에 실패했습니다.',
            ...(body.coverWarnings ?? []),
          ].join('\n'),
        );
      }
      if (body.coverWarnings?.length) {
        window.alert(body.coverWarnings.join('\n'));
      }
    },
    onSuccess: onSaved,
  });

  const applyCoverFile = (file: File) => {
    setCoverFile(file);
    setCoverUrl('');
    setCoverPreview(URL.createObjectURL(file));
  };

  const handleSave = () => {
    if (!title.trim()) {
      setFormError('제목은 필수입니다.');
      return;
    }
    if (
      isbn.trim() &&
      isbn.trim() !== book.isbn?.trim() &&
      !isValidIsbn(isbn)
    ) {
      setFormError('ISBN은 유효한 10자리 또는 13자리 번호로 입력해주세요.');
      return;
    }
    if (!isValidRegNo(regNo.trim())) {
      setFormError('등록번호는 MB+숫자 6자리 형식이어야 합니다.');
      return;
    }
    setFormError(null);
    save();
  };

  return (
    <div data-edit-book className="space-y-4">
      <CoverInput
        editable
        url={coverUrl}
        preview={coverPreview}
        onUrlChange={(value) => {
          setCoverUrl(value);
          setCoverFile(null);
          setCoverPreview('');
        }}
        onApply={applyCoverFile}
      />
      {coverFile && (
        <p className="text-sm break-all text-amber-800">
          선택된 파일: {coverFile.name} (저장할 때 업로드됩니다)
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            등록번호 <span className="text-red-600">*</span>
          </label>
          <input
            type="text"
            value={regNo}
            onChange={(e) => {
              if ((e.nativeEvent as InputEvent).isComposing) {
                setRegNo(e.target.value);
                return;
              }
              setRegNo(normalizeRegNoInput(e.target.value));
            }}
            onCompositionEnd={(e) =>
              setRegNo(normalizeRegNoInput(e.currentTarget.value))
            }
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <p className="mb-1.5 text-base font-medium text-amber-950">
            추천 도서
          </p>
          <button
            type="button"
            disabled={isChangingRecommendation || book.bookId === null}
            onClick={() =>
              changeRecommendation({
                bookId: book.bookId,
                isRecommended: !isRecommended,
              })
            }
            className="hover:bg-petal-50 inline-flex min-h-11 items-center gap-2 rounded border border-amber-900/30 bg-white px-4 py-2.5 text-base font-medium text-amber-950 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 disabled:opacity-50">
            <Star
              aria-hidden="true"
              className={`h-4 w-4 shrink-0 ${isRecommended ? 'fill-amber-300 text-amber-800' : ''}`}
            />
            {isChangingRecommendation
              ? '반영 중...'
              : isRecommended
                ? '추천 해제'
                : '추천 도서로 지정'}
          </button>
          {recommendationError && (
            <p role="alert" className="mt-1.5 text-sm text-red-700">
              {recommendationError.message}
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            제목 <span className="text-red-600">*</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            ISBN
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={isbn}
              onChange={(e) => {
                setIsbn(e.target.value);
                setIsbnLookupError(null);
              }}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 font-mono text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
            />
            <button
              type="button"
              disabled={isLookingUpIsbn}
              onClick={handleIsbnLookup}
              className="hover:bg-petal-50 shrink-0 rounded border border-amber-900/30 bg-white/50 px-4 py-2.5 text-base whitespace-nowrap text-amber-950 transition disabled:opacity-50">
              {isLookingUpIsbn ? '조회 중...' : '조회'}
            </button>
          </div>
          {isbnLookupError && (
            <p className="mt-1.5 text-sm text-red-600">{isbnLookupError}</p>
          )}
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            저자
          </label>
          <input
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            출판사
          </label>
          <input
            type="text"
            value={publisher}
            onChange={(e) => setPublisher(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            출판일
          </label>
          <input
            type="text"
            value={pubDate}
            onChange={(e) => setPubDate(e.target.value)}
            onBlur={() => setPubDate(formatPublicationDate(pubDate))}
            placeholder="예: 2017-03-31"
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            페이지
          </label>
          <input
            type="text"
            value={page}
            onChange={(e) => setPage(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            정가
          </label>
          <input
            type="text"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            상태
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2.5 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            저자기호
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={authorCode}
              onChange={(e) => setAuthorCode(e.target.value)}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                setAuthorCode(
                  generateAuthorCode(author.trim(), title.trim()) ?? '',
                )
              }
              className="hover:bg-petal-50 shrink-0 rounded border border-amber-900/30 bg-white/50 px-4 py-2.5 text-base text-amber-950 transition">
              자동생성
            </button>
          </div>
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            기증자명
          </label>
          <input
            type="text"
            value={donorName}
            onChange={(e) => setDonorName(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-base font-medium text-amber-950">
            분류코드
          </label>
          <div className="flex gap-2">
            <select
              value={categoryMain}
              onChange={(e) => {
                setCategoryMain(e.target.value);
                setCategory('');
              }}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2.5 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
              <option value="">대분류</option>
              {mainOptions.map(([code, label]) => (
                <option key={code} value={code}>
                  {code} {label}
                </option>
              ))}
            </select>
            <select
              value={category}
              disabled={!categoryMain}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2.5 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none disabled:opacity-50">
              <option value="">세부분류</option>
              {categories
                .filter((c) => c.main_code === categoryMain)
                .map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} {c.label}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <label className="space-y-1.5 text-base font-medium text-amber-950">
          <span className="block">권차</span>
          <input
            type="text"
            name="volume"
            value={volume}
            onChange={(e) => setVolume(e.target.value)}
            className="block w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base font-normal focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </label>
        <label className="space-y-1.5 text-base font-medium text-amber-950">
          <span className="block">시리즈명</span>
          <input
            type="text"
            name="seriesTitle"
            value={seriesTitle}
            onChange={(e) => setSeriesTitle(e.target.value)}
            className="block w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base font-normal focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </label>
        <label className="space-y-1.5 text-base font-medium text-amber-950 sm:col-span-2">
          <span className="block">줄거리</span>
          <textarea
            name="description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="block w-full resize-y rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base font-normal focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </label>
      </div>

      <div className="sticky bottom-0 z-10 -mx-6 border-t border-amber-900/10 bg-white px-6 py-4 sm:-mx-8 sm:px-8">
        {(formError || saveError) && (
          <p role="alert" className="mb-3 text-sm text-red-600">
            {formError ?? saveError?.message}
          </p>
        )}
        <div className="flex items-center justify-end gap-3">
          {onDelete && (
            <button
              type="button"
              disabled={isDeleting}
              onClick={onDelete}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-red-800/30 py-3 text-base font-medium text-red-800 transition hover:bg-red-50 disabled:opacity-50 sm:mr-auto sm:w-auto sm:px-6">
              <Trash2 className="h-4 w-4" />
              {isDeleting ? '삭제 중...' : '도서 삭제'}
            </button>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="w-full rounded bg-red-900 py-3 text-lg font-medium text-white transition hover:bg-red-800 disabled:opacity-50 sm:w-auto sm:px-8">
            {isSaving ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>

      {lookupResult && (
        <IsbnCompareModal
          result={lookupResult}
          fields={LOOKUP_FIELDS}
          currentValues={{
            title,
            author,
            publisher,
            page,
            price,
            pubDate,
            volume,
            description,
            coverUrl: coverPreview || coverUrl,
          }}
          onApply={handleApplyLookup}
          onClose={() => setLookupResult(null)}
        />
      )}
    </div>
  );
}

export default function BookManagementList({
  categoryCode = '',
  view,
  renderHeader,
  toolbarActions,
}: {
  categoryCode?: string;
  view?: 'recent';
  toolbarActions?: ReactNode;
  renderHeader?: (controls: {
    activeTab: 'all' | 'recommended';
    onTabChange: (tab: 'all' | 'recommended') => void;
    categories: BookCategory[];
  }) => ReactNode;
} = {}) {
  const queryClient = useQueryClient();
  const refreshBookCatalog = () =>
    queryClient.invalidateQueries({
      predicate: ({ queryKey }) =>
        queryKey[0] === 'admin-books' || queryKey[0] === 'admin-categories',
    });
  const [activeTab, setActiveTab] = useState<'all' | 'recommended'>('all');
  const [searchText, setSearchText] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const [searchField, setSearchField] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingBook, setEditingBook] = useState<BookRow | null>(null);
  const [isSaveComplete, setIsSaveComplete] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedCopies, setSelectedCopies] = useState(
    new Map<number, BookRow>(),
  );
  const [labelStep, setLabelStep] = useState<'selection' | 'print' | null>(
    null,
  );
  const [sort, setSort] = useState<'latest' | 'reg_no' | 'category' | 'title'>(
    'latest',
  );
  const scrollRef = useHorizontalWheel();

  const selectCopies = (copies: BookRow[], checked: boolean) => {
    setSelectedCopies((previous) => {
      const next = new Map(previous);
      for (const book of copies) {
        if (checked) next.set(book.copyId, book);
        else next.delete(book.copyId);
      }
      return next;
    });
  };

  function applySearch(value: string) {
    setSearchQuery(value.trim());
    setSearchText('');
    setCurrentPage(1);
  }

  useEffect(() => {
    if (isComposing || !searchText.trim() || activeTab !== 'all') return;
    const timer = setTimeout(() => applySearch(searchText), 800);
    return () => clearTimeout(timer);
  }, [searchText, isComposing, activeTab]);

  const querySearch = activeTab === 'all' ? searchQuery : '';

  function updateSearchText(value: string) {
    if (searchField === 'all' || searchField === 'reg_no') {
      const regNo = normalizeRegNoInput(value.trim());
      if (isValidRegNo(regNo)) {
        setSearchText(regNo);
        return;
      }
    }
    setSearchText(value);
  }
  const {
    data,
    isLoading,
    isFetching,
    error: listError,
    refetch,
  } = useQuery({
    queryKey: [
      'admin-books',
      activeTab,
      querySearch,
      searchField,
      currentPage,
      sort,
      categoryCode,
      view,
    ],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ page: String(currentPage), sort });
      if (querySearch) {
        params.set('q', querySearch);
        params.set('field', searchField);
      }
      if (categoryCode) params.set('category', categoryCode);
      if (view) params.set('view', view);
      if (activeTab === 'recommended') params.set('recommended', 'true');
      const res = await fetch(`/api/admin/books?${params}`, { signal });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '목록 조회에 실패했습니다.');
      return body as BookListResponse;
    },
  });

  const {
    mutate: deleteBook,
    isPending: isDeleting,
    error: deleteError,
    variables: deletingCopyId,
  } = useMutation({
    mutationFn: async (copyId: number) => {
      const res = await fetch(`/api/admin/books/${copyId}`, {
        method: 'DELETE',
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '삭제에 실패했습니다.');
    },
    onSuccess: refreshBookCatalog,
  });

  const handleDelete = (book: BookRow, onDeleted?: () => void) => {
    if (
      window.confirm(
        `"${book.title}" (${book.regNo})을(를) 삭제할까요? 되돌릴 수 없습니다.`,
      )
    ) {
      deleteBook(book.copyId, {
        onSuccess: () => {
          selectCopies([book], false);
          onDeleted?.();
        },
      });
    }
  };

  const {
    mutate: unrecommendBook,
    isPending: isUnrecommending,
    variables: unrecommendingBook,
    error: unrecommendError,
  } = useMutation({
    mutationFn: updateRecommendation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-books'] });
    },
  });

  const categoryQuery = useBookCategories();
  const categories = categoryQuery.data ?? [];

  const books = data?.books ?? [];
  const selectedOnPage = books.filter((book) =>
    selectedCopies.has(book.copyId),
  ).length;
  const pageChecked = books.length > 0 && selectedOnPage === books.length;
  const pageAction = pageChecked ? '전체 해제' : '전체 선택';
  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : 1;
  const safePage = data?.page ?? currentPage;
  const labelBooks = Array.from(selectedCopies.values(), (copy) => {
    const row = books.find((book) => book.copyId === copy.copyId) ?? copy;
    return {
      ...row,
      categoryMain:
        categories.find((c) => c.code === row.categoryCode)?.main_code ?? null,
    };
  });
  return (
    <div className="space-y-6">
      {deleteError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-5 py-3 text-base text-red-700">
          {deleteError.message}
        </div>
      )}
      {unrecommendError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-5 py-3 text-base text-red-700">
          {unrecommendError.message}
        </div>
      )}
      {listError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-5 py-3 text-base text-red-700">
          <span>{listError.message}</span>
          <button
            type="button"
            disabled={isFetching}
            onClick={() => void refetch()}
            className="underline underline-offset-4 disabled:opacity-50">
            다시 시도
          </button>
        </div>
      )}

      {renderHeader?.({
        activeTab,
        categories,
        onTabChange: (tab) => {
          setActiveTab(tab);
          setCurrentPage(1);
        },
      })}

      {(activeTab === 'all' || toolbarActions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          {activeTab === 'all' && (
            <div className="w-full min-w-0 space-y-2 sm:max-w-sm">
              <div
                role="group"
                aria-label="도서 검색 조건"
                className="grid grid-cols-[1fr_1.4fr_1fr_1fr] rounded-md bg-amber-950/5 p-1">
                {[
                  ['all', '전체'],
                  ['reg_no', '등록번호'],
                  ['title', '제목'],
                  ['author', '저자'],
                ].map(([field, label]) => (
                  <button
                    key={field}
                    type="button"
                    aria-pressed={searchField === field}
                    onClick={() => {
                      setSearchField(field);
                      setCurrentPage(1);
                    }}
                    className="min-h-10 rounded text-sm font-medium whitespace-nowrap text-amber-950 transition-colors hover:bg-white/70 aria-pressed:bg-red-900 aria-pressed:text-white sm:text-base">
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-amber-950" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => {
                    if ((e.nativeEvent as InputEvent).isComposing)
                      setSearchText(e.target.value);
                    else updateSearchText(e.target.value);
                  }}
                  onCompositionStart={() => setIsComposing(true)}
                  onCompositionEnd={(e) => {
                    setIsComposing(false);
                    updateSearchText(e.currentTarget.value);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.nativeEvent.isComposing &&
                      !isComposing &&
                      searchText.trim()
                    ) {
                      e.preventDefault();
                      applySearch(searchText);
                    }
                  }}
                  maxLength={200}
                  aria-label="도서 검색어"
                  placeholder={
                    searchField === 'reg_no'
                      ? '예: 1 또는 MB000001'
                      : searchField === 'title'
                        ? '제목 검색'
                        : searchField === 'author'
                          ? '저자 검색'
                          : '제목 / 저자 / 등록번호 검색'
                  }
                  className="w-full rounded border border-amber-900/30 bg-white/40 py-2.5 pr-2 pl-9 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/20 focus:outline-none"
                />
              </div>
            </div>
          )}
          {(toolbarActions || activeTab === 'all') && (
            <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
              {toolbarActions}
              {activeTab === 'all' && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={labelBooks.length === 0}
                  onClick={() => setLabelStep('selection')}
                  className="hover:bg-petal-50 inline-flex min-h-11 items-center gap-2 rounded border border-amber-900/30 bg-white px-3 py-2.5 text-base font-medium text-amber-950 disabled:opacity-50">
                  <Printer aria-hidden="true" className="h-4 w-4 shrink-0" />
                  라벨 인쇄
                  <span
                    aria-live="polite"
                    className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-red-900 px-1.5 text-xs font-semibold text-white tabular-nums">
                    {labelBooks.length}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {(querySearch || (data && !listError)) && (
          <div className="flex min-w-0 items-center gap-2 text-base text-amber-800">
            <p role="status" className="wrap-anywhere">
              {querySearch
                ? `"${querySearch}" 검색 결과`
                : categoryCode
                  ? '분류 도서'
                  : '전체'}
              {data && !listError && ` ${data.total.toLocaleString()}권`}
            </p>
            {querySearch && (
              <button
                type="button"
                aria-label="검색 초기화"
                title="검색 초기화"
                onClick={() => applySearch('')}
                className="hover:bg-petal-100 shrink-0 rounded-full p-1.5 text-amber-900">
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        <label className="ml-auto flex items-center gap-2 text-base text-amber-900">
          <ArrowDownWideNarrow aria-hidden="true" className="size-4" />
          정렬
          <select
            aria-label="도서 정렬"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort);
              setCurrentPage(1);
            }}
            className="min-w-0 rounded border border-amber-900/30 bg-white px-3 py-2 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/20 focus:outline-none">
            <option value="latest">최신 등록순</option>
            <option value="reg_no">등록번호순</option>
            <option value="category">분류번호순</option>
            <option value="title">제목순</option>
          </select>
        </label>
      </div>

      {activeTab === 'recommended' && (
        <div className="overflow-x-auto rounded-lg border border-amber-900/20 bg-white/40 shadow-sm backdrop-blur-sm">
          <table className="w-full text-left text-base">
            <thead className="border-b border-amber-900/20 text-amber-800">
              <tr>
                <th className="px-5 py-3 font-medium">표지</th>
                <th className="px-5 py-3 font-medium">제목</th>
                <th className="px-5 py-3 font-medium">저자</th>
                <th className="px-5 py-3 font-medium">출판사</th>
                <th className="px-5 py-3 font-medium">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-900/10">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-5">
                    <ListSkeleton />
                  </td>
                </tr>
              ) : listError && !data ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-8 text-center text-red-700">
                    목록을 불러오지 못했습니다.
                  </td>
                </tr>
              ) : books.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-8 text-center text-amber-900/50">
                    추천 도서가 없습니다. &quot;전체 도서&quot; 탭에서 책을
                    수정해 추천으로 표시해주세요.
                  </td>
                </tr>
              ) : (
                books.map((book) => (
                  <tr key={book.copyId}>
                    <td className="px-5 py-3">
                      {book.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={book.coverUrl}
                          alt=""
                          className="h-14 w-10 rounded-sm object-cover"
                        />
                      ) : (
                        <div className="bg-petal-200 h-14 w-10 rounded-sm" />
                      )}
                    </td>
                    <td className="px-5 py-3 text-amber-950">{book.title}</td>
                    <td className="px-5 py-3 text-amber-800">
                      {book.author ?? '-'}
                    </td>
                    <td className="px-5 py-3 text-amber-800">
                      {book.publisher ?? '-'}
                    </td>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        disabled={
                          book.bookId === null ||
                          (isUnrecommending &&
                            unrecommendingBook?.bookId === book.bookId)
                        }
                        onClick={() =>
                          unrecommendBook({
                            bookId: book.bookId,
                            isRecommended: false,
                          })
                        }
                        className="hover:bg-petal-50 rounded border border-amber-900/30 bg-white px-3 py-1.5 text-sm font-medium text-amber-950 transition disabled:opacity-50">
                        해제
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'all' && (
        <>
          <div
            ref={scrollRef}
            className="scrollbar-visible max-h-[70vh] max-w-full overflow-auto rounded-lg border border-amber-900/20 bg-white/40 shadow-sm backdrop-blur-sm">
            <table className="w-full min-w-max text-left text-base whitespace-nowrap">
              <thead className="border-b border-amber-900/20 text-amber-800">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-10 bg-white px-1 shadow-sm">
                    <label
                      title={`현재 페이지 ${pageAction}`}
                      className="grid min-h-11 min-w-11 cursor-pointer place-items-center">
                      <input
                        type="checkbox"
                        aria-label={`현재 페이지 ${pageAction}`}
                        disabled={!books.length}
                        checked={pageChecked}
                        ref={(input) => {
                          if (input)
                            input.indeterminate =
                              selectedOnPage > 0 && !pageChecked;
                        }}
                        onChange={(event) =>
                          selectCopies(books, event.target.checked)
                        }
                        className="h-5 w-5 cursor-pointer accent-red-900 disabled:cursor-default"
                      />
                    </label>
                  </th>
                  <th className="px-5 py-3 font-medium">표지</th>
                  <th className="px-5 py-3 font-medium">등록번호</th>
                  <th className="px-5 py-3 font-medium">제목</th>
                  <th className="px-5 py-3 font-medium">저자</th>
                  <th className="px-5 py-3 font-medium">출판사</th>
                  <th className="px-5 py-3 font-medium">ISBN</th>
                  <th className="px-5 py-3 font-medium">출판일</th>
                  <th className="px-5 py-3 font-medium">페이지</th>
                  <th className="px-5 py-3 font-medium">정가</th>
                  <th className="px-5 py-3 font-medium">저자기호</th>
                  <th className="px-5 py-3 font-medium">기증자명</th>
                  <th className="px-5 py-3 font-medium">카테고리</th>
                  <th className="px-5 py-3 font-medium">상태</th>
                  <th className="sticky right-0 z-10 w-16 min-w-16 bg-white px-2 py-3 text-center font-medium shadow-sm">
                    관리
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-900/10">
                {isLoading ? (
                  <tr>
                    <td colSpan={15} className="px-5">
                      <ListSkeleton />
                    </td>
                  </tr>
                ) : listError && !data ? (
                  <tr>
                    <td
                      colSpan={15}
                      className="px-5 py-8 text-center text-red-700">
                      목록을 불러오지 못했습니다.
                    </td>
                  </tr>
                ) : books.length === 0 ? (
                  <tr>
                    <td
                      colSpan={15}
                      className="px-5 py-8 text-center text-amber-900/50">
                      {querySearch
                        ? '검색 결과가 없습니다.'
                        : categoryCode === 'none'
                          ? '분류번호가 없는 도서가 없습니다.'
                          : categoryCode
                            ? '이 분류에 등록된 도서가 없습니다.'
                            : '등록된 도서가 없습니다.'}
                    </td>
                  </tr>
                ) : (
                  books.map((book) => (
                    <tr key={book.copyId}>
                      <td className="sticky left-0 z-10 bg-white px-1 shadow-sm">
                        <label className="grid min-h-11 min-w-11 cursor-pointer place-items-center">
                          <input
                            type="checkbox"
                            aria-label={`${book.regNo} 라벨 선택`}
                            checked={selectedCopies.has(book.copyId)}
                            onChange={(event) =>
                              selectCopies([book], event.target.checked)
                            }
                            className="h-5 w-5 cursor-pointer accent-red-900"
                          />
                        </label>
                      </td>
                      <td className="px-5 py-3">
                        {book.coverUrl ? (
                          <span
                            title="표지 있음"
                            className="inline-flex items-center justify-center rounded-full bg-green-100 p-1 text-green-700">
                            <Check className="h-4 w-4" />
                          </span>
                        ) : (
                          <span
                            title="표지 없음"
                            className="inline-flex items-center justify-center rounded-full bg-gray-100 p-1 text-gray-400">
                            <X className="h-4 w-4" />
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 font-mono text-sm text-amber-800">
                        {book.regNo}
                      </td>
                      <td className="px-5 py-3 text-amber-950">{book.title}</td>
                      <td className="px-5 py-3 text-amber-800">
                        {book.author ?? '-'}
                      </td>
                      <td className="px-5 py-3 text-amber-800">
                        {book.publisher ?? '-'}
                      </td>
                      <td className="px-5 py-3 font-mono text-sm text-amber-800">
                        {book.isbn ?? '-'}
                      </td>
                      <td className="px-5 py-3 text-amber-800">
                        {formatPublicationDate(book.pubDate) || '-'}
                      </td>
                      <td className="px-5 py-3 text-amber-800">
                        {book.page ?? '-'}
                      </td>
                      <td className="px-5 py-3 text-amber-800">
                        {book.price ?? '-'}
                      </td>
                      <td className="px-5 py-3 text-amber-800">
                        {book.authorCode ?? '-'}
                      </td>
                      <td className="px-5 py-3 text-amber-800">
                        {book.donorName ?? '-'}
                      </td>
                      <td className="px-5 py-3">
                        <span className="decoration-petal-400 font-medium text-amber-800 underline underline-offset-2">
                          {book.categoryCode ?? '-'}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded px-2 py-1 text-sm font-medium ${BOOK_COPY_STATUS_STYLE[book.status]}`}>
                          {book.status}
                        </span>
                      </td>
                      <td className="sticky right-0 z-10 w-16 min-w-16 bg-white px-2 py-3 shadow-sm">
                        <div className="flex justify-center">
                          <button
                            type="button"
                            aria-label="수정"
                            onClick={() => {
                              setIsSaveComplete(false);
                              setEditingBook(book);
                            }}
                            className="text-petal-600 hover:text-amber-950">
                            <SquarePen className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={isFetching || safePage <= 1}
            onClick={() => setCurrentPage(safePage - 1)}
            className="hover:bg-petal-50 rounded border border-amber-900/30 bg-white/40 px-4 py-2 text-base text-amber-950 transition disabled:opacity-40">
            이전
          </button>
          <span className="text-base text-amber-800">
            {safePage} / {totalPages}페이지
          </span>
          <button
            type="button"
            disabled={isFetching || safePage >= totalPages}
            onClick={() => setCurrentPage(safePage + 1)}
            className="hover:bg-petal-50 rounded border border-amber-900/30 bg-white/40 px-4 py-2 text-base text-amber-950 transition disabled:opacity-40">
            다음
          </button>
        </div>
      )}
      {labelStep === 'selection' && (
        <Modal
          title="라벨 인쇄할 도서"
          onClose={() => setLabelStep(null)}
          footer={
            <>
              <button
                type="button"
                aria-label="라벨 선택 해제"
                disabled={labelBooks.length === 0}
                onClick={() => setSelectedCopies(new Map())}
                className="hover:bg-petal-50 min-h-11 rounded border border-amber-900/25 bg-white px-4 py-2 text-base text-amber-950 disabled:opacity-50">
                전체 해제
              </button>
              <button
                type="button"
                disabled={labelBooks.length === 0}
                onClick={() => setLabelStep('print')}
                className="inline-flex min-h-11 items-center gap-2 rounded bg-red-900 px-4 py-2 text-base font-medium text-white hover:bg-red-800 disabled:opacity-50">
                <Printer aria-hidden="true" className="h-4 w-4 shrink-0" />
                인쇄 미리보기
              </button>
            </>
          }>
          {labelBooks.length > 0 ? (
            <div>
              <p className="mb-3 text-sm font-medium text-amber-900">
                {labelBooks.length.toLocaleString('ko-KR')}권 선택
              </p>
              <div className="overflow-hidden rounded-md border border-amber-900/20">
                <table
                  aria-label="선택한 도서"
                  className="w-full table-fixed text-left">
                  <thead className="bg-petal-200 border-b border-amber-900/15 text-sm text-amber-900">
                    <tr>
                      <th
                        scope="col"
                        className="w-24 px-2 py-2.5 sm:w-32 sm:px-4">
                        등록번호
                      </th>
                      <th scope="col" className="px-2 py-2.5 sm:px-4">
                        제목
                      </th>
                      <th scope="col" className="w-12">
                        <span className="sr-only">선택 해제</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-900/15">
                    {labelBooks.map((book) => (
                      <tr key={book.copyId} className="hover:bg-petal-50">
                        <td className="px-2 py-2 font-mono text-sm wrap-anywhere text-amber-800 sm:px-4">
                          {book.regNo}
                        </td>
                        <td className="px-2 py-2 text-base wrap-anywhere text-amber-950 sm:px-4">
                          {book.title}
                        </td>
                        <td className="pr-1">
                          <button
                            type="button"
                            title="선택 해제"
                            aria-label={`${book.regNo} 선택 해제`}
                            onClick={() => selectCopies([book], false)}
                            className="hover:bg-petal-100 grid size-11 place-items-center rounded text-amber-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red-900">
                            <X aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="text-base text-amber-800">선택한 도서가 없습니다.</p>
          )}
        </Modal>
      )}
      {isSaveComplete && (
        <div
          role="status"
          className="fixed right-4 bottom-6 left-4 z-50 flex items-center gap-3 rounded-lg border border-green-800/20 bg-white p-4 text-green-900 shadow-lg sm:left-auto sm:max-w-md">
          <Check aria-hidden="true" className="h-5 w-5 shrink-0" />
          <p className="min-w-0 flex-1 text-base break-keep">
            도서 정보가 수정되었습니다.
          </p>
          <button
            type="button"
            aria-label="알림 닫기"
            title="알림 닫기"
            onClick={() => setIsSaveComplete(false)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      )}

      {labelStep === 'print' && !categoryQuery.data && (
        <Modal title="라벨 인쇄" onClose={() => setLabelStep('selection')}>
          {categoryQuery.error ? (
            <button type="button" onClick={() => void categoryQuery.refetch()}>
              분류 정보 다시 불러오기
            </button>
          ) : (
            '분류 정보를 불러오는 중...'
          )}
        </Modal>
      )}
      {labelStep === 'print' && categoryQuery.data && (
        <BookLabelPrint
          books={labelBooks}
          onClose={() => setLabelStep('selection')}
        />
      )}
      {editingBook && (
        <Modal title="도서 정보 수정" onClose={() => setEditingBook(null)}>
          <EditBookForm
            copyId={editingBook.copyId}
            onRecommendationChanged={() => {
              void queryClient.invalidateQueries({ queryKey: ['admin-books'] });
            }}
            onSaved={() => {
              setEditingBook(null);
              setIsSaveComplete(true);
              void refreshBookCatalog();
            }}
            onDelete={() =>
              handleDelete(editingBook, () => setEditingBook(null))
            }
            isDeleting={isDeleting && deletingCopyId === editingBook.copyId}
          />
        </Modal>
      )}
    </div>
  );
}
