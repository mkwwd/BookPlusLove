import { MEMBER_PAGE_SIZE } from '@/lib/mypage';
import {
  currentMember,
  memberDonations,
  memberFavorites,
  memberHistory,
  memberParishes,
} from '@/utils/supabase/mypage';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const view = params.get('view');
  const offset = Number(params.get('offset') ?? 0);
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset % MEMBER_PAGE_SIZE ||
    offset > Number.MAX_SAFE_INTEGER - MEMBER_PAGE_SIZE ||
    (view !== 'history' &&
      view !== 'favorites' &&
      view !== 'donations' &&
      view !== 'parishes')
  ) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }
  try {
    const member = await currentMember();
    if (!member)
      return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    const lists = {
      history: memberHistory,
      favorites: memberFavorites,
      donations: memberDonations,
    };
    const result =
      view === 'parishes'
        ? await memberParishes(member.parish_id)
        : await lists[view](member.id, offset);
    return Response.json(result, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return Response.json(
      { error: '회원 정보를 불러오지 못했습니다.' },
      { status: 500 },
    );
  }
}
