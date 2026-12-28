import { recentRegistrationStart } from '@/lib/bookCopy';
import { normalizePublicationDate } from '@/lib/publicationDate';
import { isValidRegNo } from '@/lib/regNo';
import { requireAdmin } from '@/utils/supabase/admin';
import { withBookCoverCleanup } from '@/utils/supabase/bookCover';
import { supabaseServer } from '@/utils/supabase/server';

interface IncomingBook {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  coverUrl?: string;
  description?: string;
  page?: string;
  price?: string;
  pubDate?: string;
  volume?: string;
  seriesTitle?: string;
  aladinItemId?: number;
  category: string;
  authorCode: string;
  donorName: string;
  donorUserId?: number | null;
  regNo: string;
}

interface FailedItem {
  title: string;
  regNo: string;
  error: string;
}

interface BookRow {
  id: number;
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  cover_url: string | null;
  page: string | null;
  price: string | null;
  pub_date: string | null;
  author_code: string | null;
  category_code: string | null;
  is_recommended: boolean;
}

interface BookCopyRow {
  id: number;
  reg_no: string;
  status: string;
  donor_name: string | null;
  books: BookRow | BookRow[] | null;
}

const PAGE_SIZE = 50;
type Match = 'exact' | 'partial' | 'text' | 'default';

export async function GET(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const params = new URL(request.url).searchParams;
  const pageInput = params.get('page') ?? '1';
  const requestedPage = Number(pageInput);
  const search = (params.get('q') ?? '').trim();
  const field = params.get('field') ?? 'all';
  const recommended = params.get('recommended') === 'true';
  const sort = params.get('sort') ?? 'latest';
  const view = params.get('view');
  const weekAgo = recentRegistrationStart();
  const categoryCode = (params.get('category') ?? '').trim();
  if (
    !/^[1-9]\d*$/.test(pageInput) ||
    !Number.isSafeInteger(requestedPage) ||
    requestedPage > Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE) ||
    search.length > 200 ||
    !['all', 'reg_no', 'title', 'author'].includes(field) ||
    (categoryCode !== '' &&
      categoryCode !== 'none' &&
      !/^\d{3}$/.test(categoryCode)) ||
    !['latest', 'reg_no', 'category', 'title'].includes(sort)
  ) {
    return Response.json(
      {
        error:
          '페이지 번호, 검색어, 분류코드 또는 정렬 기준이 올바르지 않습니다.',
      },
      { status: 400 },
    );
  }

  const digits = /^(?:MB)?(\d{1,6})$/i.exec(search)?.[1];
  const exact = digits ? 'MB' + digits.padStart(6, '0') : null;
  const ranked = field === 'all' && exact !== null;
  if (field === 'reg_no' && search && !exact)
    return Response.json({ books: [], total: 0, page: 1, pageSize: PAGE_SIZE });

  const query = (match: Match, offset: number, size: number, head = false) => {
    const textOnly =
      match === 'text' ||
      (!!search && (field === 'title' || field === 'author'));
    const combined = match === 'default' && !!search && field === 'all';
    let result = supabaseServer.from('book_copies').select(
      `id, reg_no, status, donor_name,
        books${recommended || categoryCode || textOnly ? '!inner' : ''}(id, isbn, title, author, publisher, cover_url, page, price, pub_date, author_code, category_code, is_recommended)${combined ? ', matched_books:books()' : ''}`,
      { count: 'exact', head },
    );
    if (recommended) result = result.eq('books.is_recommended', true);
    if (view === 'recent') result = result.gte('created_at', weekAgo);
    if (categoryCode === 'none') {
      result = result.is('books.category_code', null);
    } else if (categoryCode) {
      result = result.eq('books.category_code', categoryCode);
    }
    if (match === 'exact') {
      result = result.eq('reg_no', exact);
    } else if (match === 'partial') {
      result = result.neq('reg_no', exact).filter('reg_no', 'imatch', search);
    } else if (search) {
      // A quoted, escaped regex preserves literal %, _, * and filter punctuation.
      const pattern = JSON.stringify(
        search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      );
      const textFilter =
        field === 'title' || field === 'author'
          ? `${field}.imatch.${pattern}`
          : `title.imatch.${pattern},author.imatch.${pattern}`;
      result = result.or(textFilter, {
        referencedTable: combined ? 'matched_books' : 'books',
      });
      if (combined)
        result = result.or(
          `reg_no.imatch.${pattern},matched_books.not.is.null`,
        );
      // A book can also match by title or author. Only return each copy once.
      if (match === 'text')
        result = result.or(
          `reg_no.is.null,and(reg_no.neq.${exact},reg_no.not.imatch.${pattern})`,
        );
    }
    let listQuery = result;
    if (sort === 'category') {
      // Order the copies by their related book, not just the embedded object.
      listQuery = listQuery
        .order('books(category_code)', { ascending: true, nullsFirst: false })
        .order('books(author_code)', { ascending: true, nullsFirst: false });
    } else if (sort === 'title') {
      listQuery = listQuery.order('books(title)', {
        ascending: true,
        nullsFirst: false,
      });
    }
    listQuery =
      sort === 'latest'
        ? listQuery.order('id', { ascending: false })
        : listQuery
            .order('reg_no', { ascending: true, nullsFirst: false })
            .order('id', { ascending: true });
    return listQuery.range(offset, offset + size - 1).returns<BookCopyRow[]>();
  };

  const loadPage = async (page: number) => {
    const offset = (page - 1) * PAGE_SIZE;
    if (!ranked)
      return query(
        field === 'reg_no' && search ? 'exact' : 'default',
        offset,
        PAGE_SIZE,
      );

    // Translate the global page into ranges in the three disjoint result sets.
    const groups = ['exact', 'partial', 'text'] as const;
    const first = await Promise.all(
      groups.map((group) => query(group, 0, PAGE_SIZE, page > 1)),
    );
    const failure = first.find((part) => part.error);
    if (failure) return failure;
    let count = 0;
    const chunks = groups.map((group, i) => {
      const start = count;
      count += first[i].count ?? 0;
      if (page === 1) return first[i];
      const from = Math.max(offset, start);
      const to = Math.min(offset + PAGE_SIZE, count);
      return from < to ? query(group, from - start, to - from) : first[i];
    });
    const parts = await Promise.all(chunks);
    const data = parts.flatMap((part) => part.data ?? []).slice(0, PAGE_SIZE);
    return parts.find((part) => part.error) ?? { ...first[0], data, count };
  };

  let page = requestedPage;
  let result = await loadPage(page);
  // PostgREST returns 416 for an offset past the last row after a deletion.
  if (
    page > 1 &&
    (result.status === 416 || (!result.error && !result.data?.length))
  ) {
    const first = await loadPage(1);
    if (first.error)
      return Response.json({ error: first.error.message }, { status: 500 });
    page = Math.max(1, Math.ceil((first.count ?? 0) / PAGE_SIZE));
    result = page === 1 ? first : await loadPage(page);
  }
  const { data, error: listError, count } = result;
  const total = count ?? 0;
  if (listError) {
    return Response.json({ error: listError.message }, { status: 500 });
  }

  const books = (data ?? []).map((row) => {
    const book = Array.isArray(row.books) ? row.books[0] : row.books;
    return {
      copyId: row.id,
      bookId: book?.id ?? null,
      regNo: row.reg_no,
      status: row.status,
      donorName: row.donor_name,
      isbn: book?.isbn ?? null,
      title: book?.title ?? '(제목 없음)',
      author: book?.author ?? null,
      publisher: book?.publisher ?? null,
      coverUrl: book?.cover_url ?? null,
      page: book?.page ?? null,
      price: book?.price ?? null,
      pubDate: book?.pub_date ?? null,
      authorCode: book?.author_code ?? null,
      isRecommended: book?.is_recommended ?? false,
      categoryCode: book?.category_code ?? null,
    };
  });

  return Response.json({ books, total, page, pageSize: PAGE_SIZE });
}

export async function POST(request: Request) {
  const { error: authError } = await requireAdmin(
    '관리자만 도서를 등록할 수 있습니다.',
  );
  if (authError) return authError;

  const body = await request.json().catch(() => null);
  const books = Array.isArray(body?.books)
    ? (body.books as IncomingBook[])
    : [];

  const response = await registerBooks(books);
  return withBookCoverCleanup(
    books.map((book) => book?.coverUrl),
    response,
  );
}

async function registerBooks(books: IncomingBook[]) {
  if (books.length === 0) {
    return Response.json({ error: '등록할 도서가 없습니다.' }, { status: 400 });
  }

  for (const book of books) {
    const pubDate = normalizePublicationDate(book.pubDate);
    if (pubDate === undefined) {
      return Response.json(
        {
          error: `등록번호 ${book.regNo}의 출판일을 확인해주세요. 연도, 연월 또는 전체 날짜를 정확히 입력해주세요.`,
        },
        { status: 400 },
      );
    }
    book.pubDate = pubDate ?? undefined;
    if (!book.title?.trim()) {
      return Response.json(
        { error: '제목이 비어있는 도서가 있습니다.' },
        { status: 400 },
      );
    }
    if (!isValidRegNo(book.regNo ?? '')) {
      return Response.json(
        {
          error: `"${book.title}"의 등록번호(${book.regNo || '없음'})가 MB+숫자 6자리 형식이 아닙니다.`,
        },
        { status: 400 },
      );
    }
  }

  const regNos = books.map((b) => b.regNo.trim());
  if (new Set(regNos).size !== regNos.length) {
    return Response.json(
      { error: '요청 안에 등록번호가 중복된 도서가 있습니다.' },
      { status: 400 },
    );
  }

  let registered = 0;
  const failed: FailedItem[] = [];

  for (const book of books) {
    const isbn = book.isbn?.trim() || null;
    let bookId: number | null = null;

    if (isbn) {
      const { data: existing } = await supabaseServer
        .from('books')
        .select('id')
        .eq('isbn', isbn)
        .maybeSingle();
      bookId = existing?.id ?? null;
    }

    if (!bookId) {
      const { data: inserted, error: insertBookError } = await supabaseServer
        .from('books')
        .insert({
          isbn,
          title: book.title.trim(),
          author: book.author?.trim() || null,
          publisher: book.publisher?.trim() || null,
          cover_url: book.coverUrl || null,
          description: book.description || null,
          page: book.page || null,
          price: book.price || null,
          pub_date: book.pubDate || null,
          volume: book.volume || null,
          series_title: book.seriesTitle || null,
          aladin_item_id: book.aladinItemId ?? null,
          category_code: book.category || null,
          author_code: book.authorCode?.trim() || null,
        })
        .select('id')
        .single();

      if (insertBookError) {
        failed.push({
          title: book.title,
          regNo: book.regNo,
          error: `도서 정보 저장 실패: ${insertBookError.message}`,
        });
        continue;
      }
      bookId = inserted.id;
    }

    const { error: insertCopyError } = await supabaseServer
      .from('book_copies')
      .insert({
        book_id: bookId,
        reg_no: book.regNo.trim(),
        donor_name: book.donorName?.trim() || null,
        donor_user_id: book.donorUserId ?? null,
      });

    if (insertCopyError) {
      failed.push({
        title: book.title,
        regNo: book.regNo,
        error:
          insertCopyError.code === '23505'
            ? '이미 사용 중인 등록번호입니다.'
            : `등록 실패: ${insertCopyError.message}`,
      });
      continue;
    }

    registered += 1;
  }

  return Response.json({ registered, failed });
}
