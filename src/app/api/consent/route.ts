import { CONSENT_VERSION } from '@/lib/consent';
import { createRouteClient } from '@/utils/supabase/route';
import { supabaseServer } from '@/utils/supabase/server';

export async function POST(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0] !== 'application/json'
  ) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (
    body?.termsConsent !== true ||
    body.privacyConsent !== true ||
    body.consentVersion !== CONSENT_VERSION ||
    typeof body.sensitiveConsent !== 'boolean' ||
    (body.sensitiveConsent && body.clear)
  ) {
    return Response.json(
      { error: '동의 내용을 확인해주세요.' },
      { status: 400 },
    );
  }
  const client = await createRouteClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user?.email)
    return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  const { error } = await supabaseServer.rpc('record_member_consent', {
    p_email: user.email,
    p_version: CONSENT_VERSION,
    p_terms: body.termsConsent,
    p_sensitive: body.sensitiveConsent,
    p_clear: body.clear === true,
  });
  if (error)
    return Response.json(
      { error: '동의 내용을 저장하지 못했습니다.' },
      { status: 500 },
    );
  return Response.json({ ok: true });
}
