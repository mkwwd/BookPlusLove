import { isSyntheticEmail } from '@/lib/email';
import { EMAIL_REGEX } from '@/lib/validation';
import { createRouteClient } from '@/utils/supabase/route';
import { supabaseServer } from '@/utils/supabase/server';

export async function PATCH(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0] !== 'application/json'
  ) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 415 });
  }

  try {
    const supabase = await createRouteClient();
    const {
      data: { user },
      error: sessionError,
    } = await supabase.auth.getUser();
    if (sessionError || !user?.email) {
      return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const email =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const currentPassword = body?.currentPassword;
    if (
      email.length > 254 ||
      !EMAIL_REGEX.test(email) ||
      isSyntheticEmail(email)
    ) {
      return Response.json(
        { error: '이메일 주소를 확인해주세요.' },
        { status: 400 },
      );
    }
    if (email === user.email.toLowerCase()) {
      return Response.json(
        { error: '현재와 다른 이메일을 입력해주세요.' },
        { status: 400 },
      );
    }
    if (
      typeof currentPassword !== 'string' ||
      !currentPassword ||
      currentPassword.length > 1024
    ) {
      return Response.json(
        { error: '현재 비밀번호를 확인해주세요.' },
        { status: 400 },
      );
    }

    const { data: verified, error: checkError } =
      await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
    if (checkError?.status === 429) {
      return Response.json(
        { error: '시도 횟수가 많습니다. 잠시 후 다시 시도해주세요.' },
        { status: 429 },
      );
    }
    if (checkError || verified.user?.id !== user.id) {
      return Response.json(
        { error: '현재 비밀번호가 올바르지 않습니다.' },
        { status: 403 },
      );
    }

    const { data: status, error: syncError } = await supabaseServer.rpc(
      'member_email_change_status',
      {
        p_current_email: user.email,
        p_next_email: email,
      },
    );
    if (syncError || status === 'not_ready') {
      return Response.json(
        { error: '이메일 변경 설정이 아직 완료되지 않았습니다.' },
        { status: 503 },
      );
    }
    if (status === 'email_in_use') {
      return Response.json(
        { error: '이미 사용 중인 이메일입니다.' },
        { status: 409 },
      );
    }
    if (status !== 'ready') {
      return Response.json(
        { error: '연결된 회원 정보를 확인할 수 없습니다.' },
        { status: 409 },
      );
    }

    const { error } = await supabaseServer.auth.admin.updateUserById(user.id, {
      email,
      email_confirm: true,
    });
    if (
      error?.code === 'email_exists' ||
      error?.code === 'user_already_exists'
    ) {
      return Response.json(
        { error: '이미 사용 중인 이메일입니다.' },
        { status: 409 },
      );
    }
    if (error) {
      return Response.json(
        { error: '이메일을 변경하지 못했습니다.' },
        { status: 500 },
      );
    }

    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    return Response.json({
      email,
      needsLogin: !refreshed || !!refreshed.error,
    });
  } catch {
    return Response.json(
      { error: '이메일을 변경하지 못했습니다.' },
      { status: 500 },
    );
  }
}
