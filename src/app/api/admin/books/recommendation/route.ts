import { requireAdmin } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

export async function PATCH(request: Request) {
  const { error: authError } = await requireAdmin();
  if (authError) return authError;

  const body = await request.json().catch(() => null);
  const bookId = body?.bookId;
  const isRecommended = body?.isRecommended;
  if (
    typeof bookId !== 'number' ||
    !Number.isSafeInteger(bookId) ||
    bookId < 0 ||
    typeof isRecommended !== 'boolean'
  ) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const { data, error } = await supabaseServer
    .from('books')
    .update({ is_recommended: isRecommended })
    .eq('id', bookId)
    .select('id')
    .maybeSingle();

  if (error)
    return Response.json(
      { error: '추천 상태를 변경하지 못했습니다.' },
      { status: 500 },
    );
  if (!data)
    return Response.json(
      { error: '해당 도서를 찾을 수 없습니다.' },
      { status: 404 },
    );
  return Response.json({ ok: true });
}
