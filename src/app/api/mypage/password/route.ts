import { isValidPassword } from '@/lib/validation';
import { createRouteClient } from '@/utils/supabase/route';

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
    const currentPassword = body?.currentPassword;
    const password = body?.password;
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
    if (typeof password !== 'string' || !isValidPassword(password)) {
      return Response.json(
        { error: '새 비밀번호는 8자 이상이며 특수문자를 포함해야 합니다.' },
        { status: 400 },
      );
    }
    if (new TextEncoder().encode(password).length > 72) {
      return Response.json(
        { error: '새 비밀번호가 너무 깁니다.' },
        { status: 400 },
      );
    }
    if (password === currentPassword) {
      return Response.json(
        { error: '현재와 다른 비밀번호를 입력해주세요.' },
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

    const { error } = await supabase.auth.updateUser({
      password,
      current_password: currentPassword,
    });
    if (error) {
      return Response.json(
        {
          error:
            '새 비밀번호를 저장하지 못했습니다. 다른 비밀번호로 다시 시도해주세요.',
        },
        { status: 400 },
      );
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      { error: '비밀번호를 변경하지 못했습니다.' },
      { status: 500 },
    );
  }
}
