import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BookShape } from '@/components/BookCard';
import BookDetailEditor from '@/components/BookDetailEditor';
import BookFavorite from '@/components/BookFavorite';
import {
  categoryGroupLabel,
  type CategoryGroupRelation,
} from '@/lib/bookCategory';
import {
  BOOK_COPY_STATUS_STYLE,
  buildCallNumber,
  LIBRARY_NAME,
} from '@/lib/bookCopy';
import { formatKoreanPublicationDate } from '@/lib/publicationDate';
import { requireAdmin } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

interface BookCategoryRow extends CategoryGroupRelation {
  label: string;
  main_code: string;
}

interface BookCopyRow {
  id: number;
  reg_no: string;
  status: string;
  donor_name?: string | null;
  donor_user_id?: number | null;
}

interface BookRow {
  id: number;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  cover_url: string | null;
  description: string | null;
  volume: string | null;
  series_title: string | null;
  page: string | null;
  price: string | null;
  pub_date: string | null;
  category_code: string | null;
  author_code: string | null;
  aladin_item_id: number | null;
  is_recommended: boolean;
  book_categories: BookCategoryRow | BookCategoryRow[] | null;
  book_copies: BookCopyRow[] | null;
}

interface BookDetail {
  id: number;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  coverUrl: string | null;
  description: string | null;
  volume: string | null;
  seriesTitle: string | null;
  page: string | null;
  price: string | null;
  pubDate: string | null;
  categoryCode: string | null;
  authorCode: string | null;
  categoryLabel: string | null;
  categoryMain: string | null;
  isRecommended: boolean;
  aladinItemId: number | null;
  copies: BookCopyRow[];
}

async function getBook(
  id: number,
  isAdmin: boolean,
): Promise<BookDetail | null> {
  const { data } = await supabaseServer
    .from('books')
    .select(
      `id, isbn, title, author, publisher, cover_url, description, volume, series_title, page, price, pub_date, category_code, author_code, aladin_item_id, is_recommended,
      book_categories(label, main_code, book_category_groups(label)),
      book_copies(id, reg_no, status${isAdmin ? ', donor_name, donor_user_id' : ''})`,
    )
    .eq('id', id)
    .maybeSingle<BookRow>();

  if (!data) return null;

  const category = data.book_categories
    ? Array.isArray(data.book_categories)
      ? data.book_categories[0]
      : data.book_categories
    : null;

  return {
    id: data.id,
    isbn: data.isbn,
    title: data.title,
    author: data.author,
    publisher: data.publisher,
    coverUrl: data.cover_url,
    description: data.description,
    volume: data.volume,
    seriesTitle: data.series_title,
    page: data.page,
    price: data.price,
    pubDate: data.pub_date,
    categoryCode: data.category_code,
    authorCode: data.author_code,
    categoryLabel: category
      ? `${categoryGroupLabel(category)} > ${category.label}`
      : null,
    aladinItemId: data.aladin_item_id,
    categoryMain: category?.main_code ?? null,
    isRecommended: data.is_recommended,
    copies: data.book_copies ?? [],
  };
}

export default async function BookDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[]; q?: string | string[] }>;
}) {
  const { id } = await params;
  const bookId = Number(id);

  if (!Number.isInteger(bookId) || bookId < 0) {
    notFound();
  }

  const isAdmin = !(await requireAdmin()).error;
  const book = await getBook(bookId, isAdmin);
  if (!book) {
    notFound();
  }

  const { from, q } = await searchParams;
  const searchQuery = from === 'search' && typeof q === 'string' ? q : '';
  const mypageHref =
    from === 'mypage-history'
      ? '/mypage?view=history'
      : from === 'mypage-favorites'
        ? '/mypage?view=favorites'
        : from === 'mypage-donations'
          ? '/mypage?view=donations'
          : from === 'mypage'
            ? '/mypage'
            : null;
  const returnHref =
    mypageHref ??
    (from === 'home'
      ? '/'
      : searchQuery
        ? `/books?${new URLSearchParams({ q: searchQuery })}`
        : '/books');
  const returnLabel = mypageHref
    ? '마이페이지로'
    : from === 'home'
      ? '홈으로'
      : searchQuery
        ? '검색 결과로'
        : '도서 검색으로';

  const publicationDate = formatKoreanPublicationDate(book.pubDate);
  const callNumber = buildCallNumber(book.categoryCode, book.authorCode);

  return (
    <div className="page-bg min-h-screen">
      <div className="mx-auto max-w-screen-2xl px-4 pt-6 pb-12 sm:px-8 sm:pt-8 sm:pb-16 lg:px-12">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <Link
            href={returnHref}
            className="inline-block text-amber-900/70 hover:underline">
            ← {returnLabel}
          </Link>
          <div className="flex flex-wrap items-start justify-end gap-2">
            <BookFavorite bookId={book.id} />
            {isAdmin && (
              <BookDetailEditor
                books={book.copies.map((copy) => ({
                  copyId: copy.id,
                  bookId: book.id,
                  regNo: copy.reg_no,
                  status: copy.status,
                  donorName: copy.donor_name ?? null,
                  donorUserId: copy.donor_user_id ?? null,
                  isbn: book.isbn,
                  title: book.title,
                  author: book.author,
                  publisher: book.publisher,
                  coverUrl: book.coverUrl,
                  description: book.description,
                  volume: book.volume,
                  seriesTitle: book.seriesTitle,
                  page: book.page,
                  price: book.price,
                  pubDate: book.pubDate,
                  authorCode: book.authorCode,
                  isRecommended: book.isRecommended,
                  aladinItemId: book.aladinItemId,
                  categoryCode: book.categoryCode,
                  categoryMain: book.categoryMain,
                  categoryLabel: book.categoryLabel,
                }))}
              />
            )}
          </div>
        </div>

        <div className="rounded-lg border border-amber-900/10 bg-white/70 p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-8 sm:flex-row">
            <div className="mx-auto w-40 shrink-0 sm:mx-0 sm:w-56">
              <BookShape coverUrl={book.coverUrl} title={book.title}>
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-950 to-amber-900">
                  <span className="font-serif text-5xl font-bold text-amber-100/40">
                    ?
                  </span>
                </div>
              </BookShape>
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="font-serif text-3xl leading-tight font-bold break-keep text-red-900 sm:text-4xl">
                {book.title}
              </h1>

              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-base text-amber-950/70 sm:text-lg">
                {book.author && <span>{book.author} 지음</span>}
                {book.publisher && <span>{book.publisher}</span>}
                {publicationDate && <span>{publicationDate}</span>}
              </div>

              <dl className="mt-6 grid grid-cols-1 gap-x-6 gap-y-2 text-base text-amber-950/80 sm:grid-cols-2">
                {book.categoryLabel && (
                  <div className="flex gap-2">
                    <dt className="shrink-0 text-amber-900/50">분류</dt>
                    <dd>{book.categoryLabel}</dd>
                  </div>
                )}
                {callNumber && (
                  <div className="flex gap-2">
                    <dt className="shrink-0 text-amber-900/50">청구기호</dt>
                    <dd className="tabular-nums">{callNumber}</dd>
                  </div>
                )}
                {book.isbn && (
                  <div className="flex gap-2">
                    <dt className="shrink-0 text-amber-900/50">ISBN</dt>
                    <dd className="tabular-nums">{book.isbn}</dd>
                  </div>
                )}
                {book.page && (
                  <div className="flex gap-2">
                    <dt className="shrink-0 text-amber-900/50">쪽수</dt>
                    <dd>{book.page}쪽</dd>
                  </div>
                )}
                {book.price && (
                  <div className="flex gap-2">
                    <dt className="shrink-0 text-amber-900/50">정가</dt>
                    <dd>{book.price}원</dd>
                  </div>
                )}
              </dl>

              {book.description && (
                <p className="mt-6 leading-7 whitespace-pre-line text-amber-950/80">
                  {book.description}
                </p>
              )}

              {book.aladinItemId && (
                <p className="mt-4 text-sm text-amber-900/50">
                  정보제공: 알라딘 ·{' '}
                  <a
                    href={`https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=${book.aladinItemId}&partner=openAPI`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-amber-900/80">
                    상품 페이지 보기
                  </a>
                </p>
              )}
            </div>
          </div>

          <div className="mt-10 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-base sm:text-lg">
              <thead>
                <tr className="border-b border-amber-900/15 text-left text-sm text-amber-900/55 sm:text-base">
                  <th className="py-2 pr-4 font-medium">자료실/서가</th>
                  <th className="py-2 pr-4 font-medium">청구기호</th>
                  <th className="py-2 pr-4 font-medium">등록번호</th>
                  <th className="py-2 font-medium">도서상태</th>
                </tr>
              </thead>
              <tbody>
                {book.copies.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-3 text-amber-700/60">
                      등록된 소장 정보가 없습니다.
                    </td>
                  </tr>
                ) : (
                  book.copies.map((copy) => (
                    <tr
                      key={copy.id}
                      className="border-b border-amber-900/5 last:border-0">
                      <td className="py-3 pr-4 whitespace-nowrap text-amber-950/80">
                        {LIBRARY_NAME}
                      </td>
                      <td className="py-3 pr-4 text-amber-950/80 tabular-nums">
                        {callNumber || '-'}
                      </td>
                      <td className="py-3 pr-4 text-amber-950/80 tabular-nums">
                        {copy.reg_no}
                      </td>
                      <td className="py-3">
                        <span
                          className={`rounded-md px-3 py-1.5 text-base font-semibold ${
                            BOOK_COPY_STATUS_STYLE[copy.status] ??
                            'bg-gray-200 text-gray-700'
                          }`}>
                          {copy.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
