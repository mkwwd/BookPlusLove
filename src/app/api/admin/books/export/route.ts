import * as XLSX from 'xlsx';

import { requireAdmin } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

const BATCH_SIZE = 500;

interface ExportRow {
  id: number;
  reg_no: string | null;
  status: string | null;
  books: {
    title: string;
    category_code: string | null;
    author_code: string | null;
    volume: string | null;
    series_title: string | null;
    author: string | null;
    publisher: string | null;
    pub_date: string | null;
    price: string | null;
    isbn: string | null;
    page: string | null;
    description: string | null;
    cover_url: string | null;
    is_recommended: boolean | null;
  } | null;
}

export async function GET() {
  const { error: authError } = await requireAdmin();
  if (authError) return authError;

  const rows: ExportRow[] = [];
  let lastId: number | undefined;
  while (true) {
    let query = supabaseServer
      .from('book_copies')
      .select(
        'id, reg_no, status, books(title, category_code, author_code, volume, series_title, author, publisher, pub_date, price, isbn, page, description, cover_url, is_recommended)',
      )
      .order('id')
      .limit(BATCH_SIZE);
    if (lastId !== undefined) query = query.gt('id', lastId);
    const { data, error } = await query.returns<ExportRow[]>();
    if (error) {
      return Response.json(
        {
          error: '전체 도서를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.',
        },
        { status: 500 },
      );
    }
    // A server-side row cap may return fewer rows than requested.
    if (!data.length) break;
    rows.push(...data);
    lastId = data[data.length - 1].id;
  }

  rows.sort(
    (a, b) => (a.reg_no ?? '').localeCompare(b.reg_no ?? '') || a.id - b.id,
  );
  const sheet = XLSX.utils.aoa_to_sheet([
    [
      '등록번호',
      '제목',
      '분류번호',
      '저자기호',
      '권차',
      '시리즈명',
      '저자',
      '출판사',
      '출판일',
      '정가',
      'ISBN',
      '쪽수',
      '도서 상태',
      '추천 도서',
      '줄거리',
      '표지 URL',
    ],
    ...rows.map(({ reg_no, status, books: book }) =>
      [
        reg_no,
        book?.title,
        book?.category_code,
        book?.author_code,
        book?.volume,
        book?.series_title,
        book?.author,
        book?.publisher,
        book?.pub_date,
        book?.price,
        book?.isbn,
        book?.page,
        status,
        book?.is_recommended ? '예' : '',
        book?.description,
        book?.cover_url,
      ].map((value) => (value == null ? '' : String(value))),
    ),
  ]);
  sheet['!cols'] = [
    14, 45, 12, 12, 10, 25, 22, 22, 14, 12, 19, 10, 14, 12, 46, 50,
  ].map((wch) => ({ wch }));
  sheet['!autofilter'] = { ref: sheet['!ref']! };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, '전체 도서');

  const file: ArrayBuffer = XLSX.write(workbook, {
    bookType: 'xlsx',
    type: 'array',
    compression: true,
  });
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
  }).format();
  return new Response(file, {
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="library-books-${date}.xlsx"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
