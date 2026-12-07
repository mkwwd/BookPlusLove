import { formatPhoneNumber, PHONE_REGEX } from '@/lib/validation';
import { currentMember } from '@/utils/supabase/mypage';
import { supabaseServer } from '@/utils/supabase/server';

export async function PATCH(request: Request) {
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
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const parishId = body?.parishId;
    if (!PHONE_REGEX.test(phone)) {
      return Response.json(
        { error: '연락처를 확인해주세요.' },
        { status: 400 },
      );
    }
    if (
      parishId !== null &&
      (!Number.isSafeInteger(parishId) || parishId < 0)
    ) {
      return Response.json({ error: '본당을 확인해주세요.' }, { status: 400 });
    }
    if (parishId !== null && parishId !== member.parish_id) {
      const { data, error } = await supabaseServer
        .from('parishes')
        .select('id')
        .eq('id', parishId)
        .eq('is_verified', true)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        return Response.json(
          { error: '선택할 수 없는 본당입니다.' },
          { status: 400 },
        );
      }
    }
    const normalizedPhone = formatPhoneNumber(phone);
    const { error } = await supabaseServer
      .from('users')
      .update({ phone: normalizedPhone, parish_id: parishId })
      .eq('id', member.id)
      .eq('email', member.email)
      .select('id')
      .single();
    if (error) throw error;
    return Response.json({ phone: normalizedPhone, parishId });
  } catch {
    return Response.json(
      { error: '회원 정보를 저장하지 못했습니다.' },
      { status: 500 },
    );
  }
}
