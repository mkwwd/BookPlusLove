import { currentMember } from '@/utils/supabase/mypage';
import { supabaseServer } from '@/utils/supabase/server';

export async function PUT(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0] !== 'application/json'
  ) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 415 });
  }
  try {
    const member = await currentMember();
    if (!member) {
      return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }
    const body = await request.json().catch(() => null);
    const { bookId, saved } = body ?? {};
    if (
      !Number.isSafeInteger(bookId) ||
      bookId < 0 ||
      typeof saved !== 'boolean'
    ) {
      return Response.json(
        { error: '도서 정보가 올바르지 않습니다.' },
        { status: 400 },
      );
    }
    const query = supabaseServer.from('book_favorites');
    const { error } = saved
      ? await query.upsert(
          { user_id: member.id, book_id: bookId },
          { onConflict: 'user_id,book_id', ignoreDuplicates: true },
        )
      : await query.delete().eq('user_id', member.id).eq('book_id', bookId);
    if (error) throw error;
    return Response.json({ saved });
  } catch {
    return Response.json(
      { error: '관심 도서를 변경하지 못했습니다.' },
      { status: 500 },
    );
  }
}
