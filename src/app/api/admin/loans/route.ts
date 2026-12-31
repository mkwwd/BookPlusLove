import {
  LOANS_PER_PAGE,
  loanPeriod,
  loanStatuses,
  type LoanStatus,
} from '@/lib/loanPeriod';
import { loanDay } from '@/lib/mypage';
import { requireAdmin } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const params = new URL(request.url).searchParams;
  const period = loanPeriod(params);
  const page = Number(params.get('page') ?? 1);
  const status = loanStatuses.find(
    (s) => s === (params.get('status') ?? 'all'),
  );
  const search = params.get('q')?.trim() ?? '';
  const memberId = params.get('memberId');
  if (
    (memberId !== null &&
      (!/^\d+$/.test(memberId) || !Number.isSafeInteger(Number(memberId)))) ||
    !period ||
    !status ||
    search.length > 200 ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > Number.MAX_SAFE_INTEGER / LOANS_PER_PAGE
  ) {
    return Response.json(
      { error: '조회 기간과 검색 조건을 확인해 주세요.' },
      { status: 400 },
    );
  }

  const today = loanDay(new Date().toISOString());
  const { column, from, until } = period;
  const listFields =
    'id, loaned_at, due_at, returned_at, memo, book_copies(reg_no, books(title)), users(id, name)';
  function query<Fields extends string>(filter: LoanStatus, fields: Fields) {
    const matches = search
      ? ',matched_copy:book_copies(books!inner()),matched_user:users()'
      : '';
    let result = supabaseServer.from('loans').select(
      // Empty embeds filter title/name matches without changing the returned row.
      `${fields}${matches}` as Fields,
      fields === 'id' ? { head: true, count: 'exact' } : undefined,
    );
    if (memberId !== null) result = result.eq('user_id', Number(memberId));
    if (from) result = result.gte(column, from);
    if (until) result = result.lt(column, until);
    if (column === 'returned_at' || filter === '반납완료')
      result = result.not('returned_at', 'is', null);
    if (filter === '연체중')
      result = result.is('returned_at', null).lt('due_at', today);
    if (filter === '대여중')
      result = result
        .is('returned_at', null)
        .or('due_at.is.null,due_at.gte.' + today);
    if (search) {
      const literal = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      result = result
        .filter('matched_copy.books.title', 'match', literal)
        .filter('matched_user.name', 'match', literal)
        .or('matched_copy.not.is.null,matched_user.not.is.null');
    }
    return result;
  }
  const list = (number: number) =>
    query(status, listFields)
      .order(column, { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .range((number - 1) * LOANS_PER_PAGE, number * LOANS_PER_PAGE - 1);
  const [rows, active, overdue, returned] = await Promise.all([
    list(page),
    query('대여중', 'id'),
    query('연체중', 'id'),
    query('반납완료', 'id'),
  ]);
  if (active.error || overdue.error || returned.error)
    return Response.json(
      { error: '대출 건수를 조회하지 못했습니다.' },
      { status: 500 },
    );
  const counts = {
    대여중: active.count ?? 0,
    연체중: overdue.count ?? 0,
    반납완료: returned.count ?? 0,
  };
  const statusCounts = {
    ...counts,
    all: counts.대여중 + counts.연체중 + counts.반납완료,
  };
  const pages = Math.max(1, Math.ceil(statusCounts[status] / LOANS_PER_PAGE));
  const current = Math.min(page, pages);
  const { data, error: listError } =
    current === page ? rows : await list(current);
  if (listError)
    return Response.json(
      { error: '목록 조회에 실패했습니다.' },
      { status: 500 },
    );

  const loans = (data ?? []).map((row) => {
    const copy = Array.isArray(row.book_copies)
      ? row.book_copies[0]
      : row.book_copies;
    const book = copy
      ? Array.isArray(copy.books)
        ? copy.books[0]
        : copy.books
      : null;
    const borrower = Array.isArray(row.users) ? row.users[0] : row.users;

    return {
      id: row.id,
      title: book?.title ?? '(알 수 없음)',
      regNo: copy?.reg_no ?? '-',
      borrowerId: borrower?.id ?? null,
      borrowerName: borrower?.name ?? '(알 수 없음)',
      loanedAt: row.loaned_at,
      dueAt: row.due_at,
      returnedAt: row.returned_at,
      memo: row.memo,
    };
  });

  return Response.json({ loans, statusCounts, page: current, pages });
}

export async function POST(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const body = await request.json().catch(() => null);
  const bookCopyId = Number(body?.bookCopyId);
  const userId = Number(body?.userId);
  const dueAt = typeof body?.dueAt === 'string' ? body.dueAt.trim() : '';

  if (!Number.isInteger(bookCopyId) || bookCopyId < 0) {
    return Response.json(
      { error: '도서 정보가 올바르지 않습니다.' },
      { status: 400 },
    );
  }
  if (body?.userId == null || !Number.isInteger(userId) || userId < 0) {
    return Response.json({ error: '대출자를 선택해주세요.' }, { status: 400 });
  }
  if (!DATE_REGEX.test(dueAt)) {
    return Response.json(
      { error: '반납예정일 형식이 올바르지 않습니다.' },
      { status: 400 },
    );
  }

  // 낙관적 동시성 체크: 여전히 '대여가능'인 경우에만 '대여중'으로 바꾼다.
  // 0건 업데이트되면 그 사이 다른 요청이 먼저 처리된 것.
  const { data: updated, error: updateError } = await supabaseServer
    .from('book_copies')
    .update({ status: '대여중' })
    .eq('id', bookCopyId)
    .eq('status', '대여가능')
    .select('id')
    .maybeSingle();

  if (updateError) {
    return Response.json({ error: updateError.message }, { status: 500 });
  }
  if (!updated) {
    return Response.json(
      { error: '이미 대출 중이거나 대출할 수 없는 책입니다.' },
      { status: 409 },
    );
  }

  const { data: loan, error: insertError } = await supabaseServer
    .from('loans')
    .insert({
      book_copy_id: bookCopyId,
      user_id: userId,
      due_at: dueAt,
      memo: typeof body.memo === 'string' ? body.memo.trim() || null : null,
    })
    .select('id, loaned_at, due_at')
    .single();

  if (insertError) {
    // 대출 기록 생성에 실패했으면 상태를 되돌린다.
    await supabaseServer
      .from('book_copies')
      .update({ status: '대여가능' })
      .eq('id', bookCopyId);

    return Response.json(
      { error: `대출 처리에 실패했습니다: ${insertError.message}` },
      { status: 500 },
    );
  }

  return Response.json({ loan }, { status: 201 });
}
