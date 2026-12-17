import { isValidIsbn } from '@/lib/isbn';
import { normalizePublicationDate } from '@/lib/publicationDate';
import { isValidRegNo } from '@/lib/regNo';
import { requireAdmin } from '@/utils/supabase/admin';
import { withBookCoverCleanup } from '@/utils/supabase/bookCover';
import { supabaseServer } from '@/utils/supabase/server';

const VALID_STATUSES = ['대여가능', '대여중', '분실', '폐기'];

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ copyId: string }> },
) {
  const { error: authError } = await requireAdmin();
  if (authError) return authError;

  const id = Number((await params).copyId);
  if (!Number.isSafeInteger(id) || id < 0)
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });

  const { data, error } = await supabaseServer
    .from('book_copies')
    .select(
      `copyId:id, regNo:reg_no, status, donorName:donor_name, donorUserId:donor_user_id,
      books(bookId:id, isbn, title, author, publisher, coverUrl:cover_url, description,
        volume, seriesTitle:series_title, page, price, pubDate:pub_date, authorCode:author_code,
        categoryCode:category_code, isRecommended:is_recommended, aladinItemId:aladin_item_id,
        book_categories(main_code))`,
    )
    .eq('id', id)
    .maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const book = Array.isArray(data?.books) ? data.books[0] : data?.books;
  if (!data || !book)
    return Response.json(
      { error: '해당 도서를 찾을 수 없습니다.' },
      { status: 404 },
    );
  const { book_categories, ...fields } = book;
  const category = Array.isArray(book_categories)
    ? book_categories[0]
    : book_categories;
  return Response.json({
    copyId: data.copyId,
    regNo: data.regNo,
    status: data.status,
    donorName: data.donorName,
    donorUserId: data.donorUserId,
    ...fields,
    categoryMain: category?.main_code ?? null,
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ copyId: string }> },
) {
  const { error: authError } = await requireAdmin();
  if (authError) return authError;

  const { copyId } = await params;
  const body = await request.json().catch(() => null);
  const covers: unknown[] = [body?.coverUrl];
  const response = await updateBook(copyId, body, covers);
  return withBookCoverCleanup(covers, response);
}

async function updateBook(
  copyId: string,
  body: Record<string, unknown> | null,
  covers: unknown[],
) {
  const copyIdNum = Number(copyId);
  if (!Number.isInteger(copyIdNum) || copyIdNum < 0) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const { data: existingCopy, error: findError } = await supabaseServer
    .from('book_copies')
    .select('id, book_id, books(cover_url, pub_date, isbn)')
    .eq('id', copyIdNum)
    .maybeSingle();

  if (findError) {
    return Response.json({ error: findError.message }, { status: 500 });
  }

  if (!existingCopy) {
    return Response.json(
      { error: '해당 도서를 찾을 수 없습니다.' },
      { status: 404 },
    );
  }

  const existingBook = Array.isArray(existingCopy.books)
    ? existingCopy.books[0]
    : existingCopy.books;
  covers.push(existingBook?.cover_url);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const isbn = typeof body?.isbn === 'string' ? body.isbn.trim() : '';
  const regNo = typeof body?.regNo === 'string' ? body.regNo.trim() : '';
  const status = typeof body?.status === 'string' ? body.status : '';
  let pubDate =
    body?.pubDate === undefined
      ? (existingBook?.pub_date ?? null)
      : normalizePublicationDate(body.pubDate);
  // Existing uncertain dates may survive unrelated edits, but not be newly introduced.
  if (pubDate === undefined && body?.pubDate === existingBook?.pub_date) {
    pubDate = existingBook?.pub_date;
  }
  if (pubDate === undefined) {
    return Response.json(
      {
        error:
          '출판일을 확인해주세요. 연도, 연월 또는 전체 날짜를 정확히 입력해주세요.',
      },
      { status: 400 },
    );
  }

  if (!title) {
    return Response.json({ error: '제목은 필수입니다.' }, { status: 400 });
  }
  if (isbn && isbn !== existingBook?.isbn?.trim() && !isValidIsbn(isbn)) {
    return Response.json(
      { error: 'ISBN은 유효한 10자리 또는 13자리 번호로 입력해주세요.' },
      { status: 400 },
    );
  }
  if (!isValidRegNo(regNo)) {
    return Response.json(
      { error: '등록번호가 MB+숫자 6자리 형식이 아닙니다.' },
      { status: 400 },
    );
  }
  if (!VALID_STATUSES.includes(status)) {
    return Response.json(
      { error: '상태 값이 올바르지 않습니다.' },
      { status: 400 },
    );
  }

  const { error: updateBookError } = await supabaseServer
    .from('books')
    .update({
      title,
      isbn: isbn || null,
      author:
        typeof body?.author === 'string' ? body.author.trim() || null : null,
      publisher:
        typeof body?.publisher === 'string'
          ? body.publisher.trim() || null
          : null,
      cover_url:
        typeof body?.coverUrl === 'string'
          ? body.coverUrl.trim() || null
          : null,
      page: typeof body?.page === 'string' ? body.page.trim() || null : null,
      price: typeof body?.price === 'string' ? body.price.trim() || null : null,
      pub_date: pubDate,
      ...(typeof body?.description === 'string' && {
        description: body.description.trim() || null,
      }),
      ...(typeof body?.volume === 'string' && {
        volume: body.volume.trim() || null,
      }),
      ...(typeof body?.seriesTitle === 'string' && {
        series_title: body.seriesTitle.trim() || null,
      }),
      author_code:
        typeof body?.authorCode === 'string'
          ? body.authorCode.trim() || null
          : null,
      category_code:
        typeof body?.category === 'string' ? body.category || null : null,
      ...(typeof body?.isRecommended === 'boolean' && {
        is_recommended: body.isRecommended,
      }),
      aladin_item_id:
        typeof body?.aladinItemId === 'number' ? body.aladinItemId : null,
    })
    .eq('id', existingCopy.book_id);

  if (updateBookError) {
    return Response.json(
      {
        error:
          updateBookError.code === '23505'
            ? '이미 등록된 ISBN입니다.'
            : updateBookError.message,
      },
      { status: 500 },
    );
  }

  const { error: updateCopyError } = await supabaseServer
    .from('book_copies')
    .update({
      reg_no: regNo,
      status,
      donor_name:
        typeof body?.donorName === 'string'
          ? body.donorName.trim() || null
          : null,
      donor_user_id:
        typeof body?.donorUserId === 'number' ? body.donorUserId : null,
    })
    .eq('id', copyIdNum);

  if (updateCopyError) {
    return Response.json(
      {
        error:
          updateCopyError.code === '23505'
            ? '이미 사용 중인 등록번호입니다.'
            : updateCopyError.message,
      },
      { status: 500 },
    );
  }

  return Response.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ copyId: string }> },
) {
  const { error: authError } = await requireAdmin();
  if (authError) return authError;

  const { copyId } = await params;
  const copyIdNum = Number(copyId);
  if (!Number.isInteger(copyIdNum) || copyIdNum < 0) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const { data: existingCopy, error: findCopyError } = await supabaseServer
    .from('book_copies')
    .select('book_id')
    .eq('id', copyIdNum)
    .maybeSingle();

  if (findCopyError) {
    return Response.json({ error: findCopyError.message }, { status: 500 });
  }

  if (!existingCopy) {
    return Response.json(
      { error: '해당 도서를 찾을 수 없습니다.' },
      { status: 404 },
    );
  }

  const { error: deleteError } = await supabaseServer
    .from('book_copies')
    .delete()
    .eq('id', copyIdNum);

  if (deleteError) {
    return Response.json(
      {
        error:
          deleteError.code === '23503'
            ? '대출 기록이 있는 책은 삭제할 수 없습니다.'
            : deleteError.message,
      },
      { status: deleteError.code === '23503' ? 409 : 500 },
    );
  }

  const { count: remainingCopies, error: countError } = await supabaseServer
    .from('book_copies')
    .select('id', { count: 'exact', head: true })
    .eq('book_id', existingCopy.book_id);

  if (countError) {
    return Response.json(
      {
        ok: true,
        warning: `소장본은 삭제됐지만 책 종류 정리 확인에 실패했습니다: ${countError.message}`,
      },
      { status: 207 },
    );
  }

  if (remainingCopies === 0) {
    const { error: deleteBookError } = await supabaseServer
      .from('books')
      .delete()
      .eq('id', existingCopy.book_id);

    if (deleteBookError) {
      return Response.json(
        {
          ok: true,
          warning: `소장본은 삭제됐지만 책 종류 삭제에 실패했습니다: ${deleteBookError.message}`,
        },
        { status: 207 },
      );
    }
  }

  return Response.json({
    ok: true,
    deletedBook: remainingCopies === 0,
  });
}
