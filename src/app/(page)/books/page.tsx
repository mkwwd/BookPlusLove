import { Suspense } from 'react';

import { Search } from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import {
  BookSearchResultRow,
  type BookSearchResultData,
} from '@/components/BookSearchResultRow';
import { SearchSkeleton } from '@/components/LoadingSkeleton';
import { supabaseServer } from '@/utils/supabase/server';

function sanitizeForOrFilter(value: string) {
  // PostgREST's or() filter treats , . ( ) as syntax; wrapping the value in
  // double quotes lets it contain those safely, so just escape literal
  // double quotes to avoid breaking out of the quoted value.
  return value.replace(/"/g, '\\"');
}

const PAGE_SIZE = 12;

async function SearchResults({ query, page }: { query: string; page: number }) {
  const offset = (page - 1) * PAGE_SIZE;
  const pageUrl = (number: number) =>
    '/books?' + new URLSearchParams({ q: query, page: String(number) });
  const safeQuery = sanitizeForOrFilter(query);
  const { data, count, error, status } = await supabaseServer
    .from('books')
    .select(
      `id, title, author, publisher, cover_url, pub_date, category_code, author_code,
      book_copies(id, reg_no, status)`,
      { count: 'exact' },
    )
    .or(`title.ilike."%${safeQuery}%",author.ilike."%${safeQuery}%"`)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (page > 1 && (status === 416 || (!error && !data?.length)))
    redirect(pageUrl(1));
  if (error)
    return (
      <p role="alert">
        검색 결과를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
      </p>
    );
  const pages = Math.ceil((count ?? 0) / PAGE_SIZE);

  const books: BookSearchResultData[] = (data ?? []).map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    publisher: b.publisher,
    coverUrl: b.cover_url,
    pubDate: b.pub_date,
    categoryCode: b.category_code,
    authorCode: b.author_code,
    copies: (b.book_copies ?? []).map((c) => ({
      id: c.id,
      regNo: c.reg_no,
      status: c.status,
    })),
  }));

  if (!books.length)
    return (
      <p className="text-amber-700">
        &quot;{query}&quot;에 대한 검색 결과가 없습니다.
      </p>
    );
  const linkStyle =
    'rounded border border-amber-900/20 bg-white px-5 py-3 text-amber-950 hover:bg-amber-50';
  return (
    <>
      <div className="divide-y divide-amber-900/10 rounded-lg border border-amber-900/10 bg-white/70 shadow-sm">
        {books.map((book, index) => (
          <BookSearchResultRow
            key={book.id}
            book={book}
            searchQuery={query}
            page={page}
            eager={index < 2}
          />
        ))}
      </div>
      {pages > 1 && (
        <nav
          aria-label="검색 결과 페이지"
          className="mt-8 flex items-center justify-center gap-4">
          {page > 1 && (
            <Link href={pageUrl(page - 1)} className={linkStyle}>
              이전
            </Link>
          )}
          <span aria-current="page">
            {page} / {pages}
          </span>
          {page < pages && (
            <Link href={pageUrl(page + 1)} className={linkStyle}>
              다음
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}) {
  const { q, page: rawPage } = await searchParams;
  const trimmedQuery = typeof q === 'string' ? q.trim() : '';
  const page =
    typeof rawPage === 'string' && /^[1-9]\d{0,6}$/.test(rawPage)
      ? Number(rawPage)
      : 1;

  return (
    <div className="page-bg min-h-screen">
      <div className="mx-auto max-w-screen-2xl px-4 pt-6 pb-12 sm:px-8 sm:pt-8 sm:pb-16 lg:px-12">
        <h1 className="mb-6 font-serif text-3xl font-bold text-amber-950">
          검색 결과
        </h1>

        <Form
          action="/books"
          key={trimmedQuery}
          className="relative mb-8 max-w-lg">
          <Search className="absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-amber-900/50" />
          <input
            type="text"
            name="q"
            defaultValue={trimmedQuery}
            placeholder="책 제목이나 저자를 입력해주세요"
            className="w-full rounded-full border border-amber-900/20 bg-white/70 py-4 pr-5 pl-11 text-lg placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none sm:text-xl"
          />
        </Form>

        {!trimmedQuery ? (
          <p className="text-amber-700">검색어를 입력해주세요.</p>
        ) : (
          <Suspense
            key={JSON.stringify([trimmedQuery, page])}
            fallback={<SearchSkeleton />}>
            <SearchResults query={trimmedQuery} page={page} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
