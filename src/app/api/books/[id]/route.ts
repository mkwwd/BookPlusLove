import { favoriteBookIds } from '@/components/BookFavorite';
import { detailFields, toBookDetail, type BookRow } from '@/lib/bookDetail';
import { pageAccess } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const bookId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(bookId))
    return new Response(null, { status: 400 });

  const [{ data, error }, access] = await Promise.all([
    supabaseServer
      .from('books')
      .select(`${detailFields},book_copies(id,reg_no,status)`)
      .eq('id', bookId)
      .maybeSingle<BookRow>(),
    pageAccess(),
  ]);
  if (error) return new Response(null, { status: 500 });
  if (!data) return new Response(null, { status: 404 });
  const favorites = await favoriteBookIds(
    [bookId],
    access?.agreed ? access.memberId : undefined,
  );
  return Response.json(
    {
      book: toBookDetail(data),
      favorites,
      canEdit: Boolean(access?.agreed && access.isAdmin),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
