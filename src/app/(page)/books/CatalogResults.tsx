import { Suspense } from 'react';

import {
  Search,
  LibraryBig,
  SlidersHorizontal,
  ChevronDown,
  ArrowUpDown,
} from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import BookDialog from '@/components/BookDialog';
import { favoriteBookIds } from '@/components/BookFavorite';
import { BookSearchResultRow } from '@/components/BookSearchResultRow';
import { SearchSkeleton } from '@/components/LoadingSkeleton';
import { categoryGroupLabel } from '@/lib/bookCategory';
import { detailFields, toBookDetail, type BookRow } from '@/lib/bookDetail';
import { pageAccess } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

import CategoryShelves from './CategoryShelves';

const PAGE_SIZE = 12;
const fields = {
  title: '제목',
  author: '저자',
  publisher: '출판사',
  isbn: 'ISBN',
};
const sorts = {
  recent: '등록일순',
  published: '발행일순',
  title: '제목순',
  author: '저자순',
};
export type SearchParams = Record<string, string | string[] | undefined>;

async function categories() {
  const { data, error } = await supabaseServer
    .from('book_categories')
    .select('code,label,main_code,book_category_groups(label)')
    .order('code')
    .range(0, 999);
  if (error) return null;
  const groups = new Map<
    string,
    { code: string; label: string; items: { code: string; label: string }[] }
  >();
  for (const row of data) {
    const code = 'g' + row.main_code;
    if (!groups.has(code))
      groups.set(code, {
        code,
        label: categoryGroupLabel(row) || row.main_code,
        items: [],
      });
    groups.get(code)!.items.push({ code: row.code, label: row.label });
  }
  return [...groups.values()].sort((a, b) => a.code.localeCompare(b.code));
}

function options(raw: SearchParams, browse: boolean) {
  const read = (key: string) =>
    typeof raw[key] === 'string' ? raw[key].trim().slice(0, 150) : '';
  const query = browse ? '' : read('q');
  const category = /^g?\d{3}$/.test(read('category')) ? read('category') : '';
  const within = read('within');
  const exclude = !!within && read('exclude') === '1';
  const available = read('available') === '1';
  const sort = Object.hasOwn(sorts, read('sort')) ? read('sort') : 'recent';
  const page = /^[1-9]\d{0,6}$/.test(read('page')) ? Number(read('page')) : 1;
  const requested = [raw.field].flat();
  const selected = Object.keys(fields).filter((key) => requested.includes(key));
  const columns = selected.length ? selected : Object.keys(fields);
  const path = browse ? '/books/categories' : '/books';
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (category) params.set('category', category);
  if (within) params.set('within', within);
  if (exclude) params.set('exclude', '1');
  if (available) params.set('available', '1');
  if (sort !== 'recent') params.set('sort', sort);
  if (columns.length < Object.keys(fields).length)
    for (const key of columns) params.append('field', key);
  function href(changes: Record<string, string> = {}) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return path + (next.size ? '?' + next : '');
  }
  return {
    query,
    category,
    within,
    exclude,
    available,
    sort,
    page,
    columns,
    path,
    href,
    browse,
  };
}

type Options = ReturnType<typeof options>;
type Groups = NonNullable<Awaited<ReturnType<typeof categories>>>;

function GroupLinks({ groups }: { groups: Groups }) {
  return (
    <nav aria-label="대분류" className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {groups.map((group) => (
        <Link
          key={group.code}
          prefetch={false}
          href={'/books/categories?category=' + group.code}
          className="rounded-lg px-3 py-3 font-semibold break-keep hover:bg-red-50 hover:text-red-900">
          {group.label}
        </Link>
      ))}
    </nav>
  );
}

function Filters({
  state,
  groups,
  group,
}: {
  state: Options;
  groups: Groups;
  group?: Groups[number];
}) {
  const {
    path,
    browse,
    query,
    category,
    within,
    exclude,
    available,
    sort,
    columns,
  } = state;
  const control =
    'mt-3 w-full rounded-md border border-amber-950/20 bg-white px-3 py-2.5 text-sm font-normal';
  const choice = 'flex items-center gap-2 py-1.5 text-[15px] font-normal';
  const link = (code: string, label: string) => (
    <Link
      key={code}
      prefetch={false}
      aria-current={category === code ? 'page' : undefined}
      className="block rounded-md px-3 py-2 text-[15px] break-keep hover:bg-red-50 aria-current:bg-red-50 aria-current:font-bold aria-current:text-red-900"
      href={'/books/categories?category=' + code}>
      {label}
    </Link>
  );
  return (
    <aside className="min-w-0 self-start rounded-xl border border-amber-950/15 bg-white text-amber-950 shadow-sm">
      {browse && group && (
        <nav
          aria-label="도서 분야"
          className="border-b border-amber-950/10 p-4">
          <input
            type="checkbox"
            id="category-toggle"
            className="peer sr-only lg:hidden"
          />
          <label
            htmlFor="category-toggle"
            className="flex cursor-pointer items-center gap-2 px-1 font-bold peer-focus-visible:outline lg:pointer-events-none">
            <LibraryBig size={19} />
            {group.label}
            <ChevronDown className="ml-auto lg:hidden" size={16} />
          </label>
          <div className="mt-3 hidden peer-checked:block lg:block">
            {link(group.code, '분야 홈')}
            {group.items.map((item) =>
              link(item.code, item.code + ' ' + item.label),
            )}
          </div>
        </nav>
      )}
      {(!browse || category !== group?.code) && (
        <div className="p-5">
          <input
            className="peer sr-only lg:hidden"
            id="filter-toggle"
            type="checkbox"
          />
          <label
            htmlFor="filter-toggle"
            className="flex cursor-pointer items-center gap-2 font-bold peer-focus-visible:outline lg:pointer-events-none">
            <SlidersHorizontal size={17} />
            검색 필터
            <ChevronDown className="ml-auto lg:hidden" size={16} />
          </label>
          <Form
            action={path}
            className="mt-4 hidden space-y-5 border-t border-amber-950/10 pt-4 font-semibold accent-red-900 peer-checked:block lg:block">
            <input type="hidden" name="q" value={query} />
            <input type="hidden" name="sort" value={sort} />
            {browse ? (
              <input type="hidden" name="category" value={category} />
            ) : (
              <label className="block">
                분야
                <select
                  name="category"
                  defaultValue={category}
                  className={control}>
                  <option value="">전체 분야</option>
                  {groups.map((g) => (
                    <optgroup label={g.label} key={g.code}>
                      <option value={g.code}>{g.label} 전체</option>
                      {g.items.map((i) => (
                        <option key={i.code} value={i.code}>
                          {i.code} {i.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
            <div>
              <label>
                결과 내 검색
                <input
                  className={control}
                  name="within"
                  defaultValue={within}
                  maxLength={150}
                  placeholder="검색어 입력"
                />
              </label>
              <label className={choice}>
                <input
                  type="checkbox"
                  name="exclude"
                  value="1"
                  defaultChecked={exclude}
                />
                검색어 제외
              </label>
            </div>
            <fieldset>
              <legend className="mb-1">검색 대상</legend>
              {Object.entries(fields).map(([key, name]) => (
                <label key={key} className={choice}>
                  <input
                    type="checkbox"
                    name="field"
                    value={key}
                    defaultChecked={columns.includes(key)}
                  />
                  {name}
                </label>
              ))}
            </fieldset>
            <label className={choice + ' border-t border-amber-950/10 pt-4'}>
              <input
                type="checkbox"
                name="available"
                value="1"
                defaultChecked={available}
              />
              대여 가능한 도서만
            </label>
            <div className="flex items-center gap-4 text-sm">
              <Link
                className="font-normal text-stone-600 hover:underline"
                href={
                  browse
                    ? path + (category ? '?category=' + category : '')
                    : path + (query ? '?q=' + encodeURIComponent(query) : '')
                }>
                초기화
              </Link>
              <button className="flex-1 rounded-md bg-red-900 py-3 text-white hover:bg-red-950">
                필터 적용
              </button>
            </div>
          </Form>
        </div>
      )}
    </aside>
  );
}

function pattern(text: string) {
  return '"%' + text.replace(/[\\"%_]/g, '\\$&') + '%"';
}

async function SearchResults({
  state,
  groups,
}: {
  state: Options;
  groups: Groups;
}) {
  const {
    query,
    page,
    category,
    available,
    columns,
    sort,
    within,
    exclude,
    href,
  } = state;
  const group = groups.find(
    (g) => g.code === category || g.items.some((i) => i.code === category),
  );
  const name =
    group?.code === category
      ? group.label
      : group?.items.find((i) => i.code === category)?.label;
  const offset = (page - 1) * PAGE_SIZE;
  const pageUrl = (number: number) => href({ page: String(number) });
  const selection = `${detailFields},book_copies(id,reg_no,status)` as const;
  // Filter by a second relation so the full list of copies remains visible.
  const request = supabaseServer
    .from('books')
    .select(
      available ? `${selection},available:book_copies!inner()` : selection,
      { count: 'exact' },
    );
  if (available) request.eq('available.status', '대여가능');
  if (category.startsWith('g')) {
    if (!group) return <p>분야를 찾을 수 없습니다.</p>;
    request.in(
      'category_code',
      group.items.map((i) => i.code),
    );
  } else if (category) request.eq('category_code', category);
  const include = (term: string) =>
    request.or(
      columns.map((field) => field + '.ilike.' + pattern(term)).join(','),
    );
  if (query) include(query);
  if (within) {
    if (exclude)
      for (const field of columns)
        request.or(`${field}.is.null,${field}.not.ilike.${pattern(within)}`);
    else include(within);
  }
  const order =
    sort === 'published' ? 'pub_date' : sort === 'recent' ? 'created_at' : sort;
  const { data, count, error, status } = await request
    .order(order, {
      ascending: sort === 'title' || sort === 'author',
      nullsFirst: false,
    })
    .order('id', { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1)
    .returns<BookRow[]>();
  if (page > 1 && (status === 416 || (!error && !data?.length)))
    redirect(pageUrl(1));
  if (error)
    return (
      <p role="alert">
        검색 결과를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
      </p>
    );
  const pages = Math.ceil((count ?? 0) / PAGE_SIZE);

  const books = (data ?? []).map(toBookDetail);

  const access = await pageAccess();
  const favorites = await favoriteBookIds(
    books.map((book) => book.id),
    access?.agreed ? access.memberId : undefined,
  );
  const linkStyle =
    'rounded border border-amber-900/20 bg-white px-5 py-3 text-amber-950 hover:bg-petal-50';
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl break-all text-amber-950">
          {query && <strong>‘{query}’ </strong>}
          {name || (query ? '검색 결과' : '전체 도서')}{' '}
          <strong className="ml-1 text-red-900">
            {(count ?? 0).toLocaleString('ko-KR')}건
          </strong>
        </h2>
        <nav
          aria-label="도서 정렬"
          className="flex items-center gap-1 text-sm text-stone-600">
          <ArrowUpDown size={15} className="mr-1" />
          {Object.entries(sorts).map(([key, label]) => (
            <Link
              key={key}
              href={href({ sort: key })}
              prefetch={false}
              aria-current={sort === key ? 'true' : undefined}
              className="rounded-md px-2 py-2 hover:bg-white aria-current:bg-red-900/10 aria-current:font-bold aria-current:text-red-900">
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {!books.length && (
        <p className="rounded-lg border border-amber-900/10 bg-white px-5 py-16 text-center text-stone-600">
          조건에 맞는 도서가 없습니다. 분야나 검색 필터를 변경해 보세요.
        </p>
      )}
      <div className="divide-y divide-amber-900/10 rounded-lg border border-amber-900/10 bg-white/70 shadow-sm">
        {books.map((book, index) => (
          <BookSearchResultRow
            key={book.id}
            book={book}
            resultUrl={pageUrl(page)}
            eager={index < 2}
          />
        ))}
      </div>
      <BookDialog
        books={books}
        kind="search"
        label="검색 결과"
        favorites={favorites}
        canEdit={access?.agreed && access.isAdmin}
      />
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

export default async function CatalogResults({
  raw,
  browse = false,
}: {
  raw: SearchParams;
  browse?: boolean;
}) {
  const state = options(raw, browse);
  const groups = await categories();
  const key = state.href();
  const group = browse
    ? groups?.find(
        (g) =>
          g.code === state.category ||
          g.items.some((i) => i.code === state.category),
      )
    : undefined;
  const overview = group && group.code === state.category;
  return (
    <div className="page-bg min-h-screen text-amber-950">
      <div className="mx-auto max-w-screen-2xl px-4 pt-7 pb-16 sm:px-8 lg:px-12">
        <div className="mb-7 flex flex-wrap items-center gap-4 border-b border-amber-950/15 pb-6 lg:gap-8">
          <details key={key} className="group relative">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg bg-red-900 px-4 py-3 font-semibold text-white hover:bg-red-950">
              <LibraryBig size={19} />
              분야보기
              <ChevronDown size={15} className="group-open:rotate-180" />
            </summary>
            <div className="absolute top-full left-0 z-30 mt-2 w-[min(580px,88vw)] rounded-xl border border-amber-950/10 bg-white p-3 shadow-xl">
              <GroupLinks groups={groups ?? []} />
            </div>
          </details>
          <h1 className="mr-auto font-serif text-3xl font-bold">
            {group?.label ?? (browse ? '분야별 도서' : '도서 검색')}
          </h1>
          <Form
            action="/books"
            key={state.query}
            className="relative order-last w-full sm:order-none sm:max-w-md lg:max-w-xl">
            <input
              type="search"
              aria-label="도서 검색"
              name="q"
              maxLength={150}
              defaultValue={state.query}
              placeholder="제목, 저자, 출판사, ISBN"
              className="w-full rounded-full border border-amber-950/25 bg-white py-3 pr-14 pl-6 text-lg focus:outline-red-900"
            />
            <button
              aria-label="검색"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-3 text-red-900 hover:bg-red-50">
              <Search size={22} />
            </button>
          </Form>
          {browse && (
            <Link href="/books" className="text-red-900 hover:underline">
              전체 검색
            </Link>
          )}
        </div>
        {!groups && <p role="alert">분야 목록을 불러오지 못했습니다.</p>}
        {browse && !group ? (
          <div className="rounded-xl bg-white p-5">
            <GroupLinks groups={groups ?? []} />
          </div>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[250px_minmax(0,1fr)] xl:gap-9">
            <Filters
              group={group}
              key={key}
              state={state}
              groups={groups ?? []}
            />
            <section className="min-w-0">
              <Suspense
                key={key + ':' + state.page}
                fallback={<SearchSkeleton />}>
                {overview ? (
                  <CategoryShelves group={group} />
                ) : (
                  <SearchResults state={state} groups={groups ?? []} />
                )}
              </Suspense>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
