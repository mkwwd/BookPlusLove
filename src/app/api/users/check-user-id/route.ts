import { newUserIdError, userIdMatchPattern } from '@/lib/userId';
import { supabaseServer } from '@/utils/supabase/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId')?.trim() ?? '';

  const validationError = newUserIdError(userId);
  if (validationError) {
    return Response.json({ error: validationError }, { status: 400 });
  }

  const { data, error } = await supabaseServer
    .from('users')
    .select('id')
    .filter('user_id', 'imatch', userIdMatchPattern(userId))
    .limit(1)
    .maybeSingle();

  if (error) {
    return Response.json(
      { error: '중복 확인 중 오류가 발생했습니다.' },
      { status: 500 },
    );
  }

  return Response.json({ available: !data });
}
