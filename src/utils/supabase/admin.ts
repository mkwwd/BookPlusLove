import { memberAccess } from './consent';
import { createRouteClient } from './route';
import { createSessionClient } from './session';

export async function pageAccess() {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return null;
  return memberAccess(user.email);
}

export async function requireAdmin(
  forbiddenMessage = '관리자만 이용할 수 있습니다.',
) {
  const supabase = await createRouteClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    return {
      email: null,
      error: Response.json({ error: '로그인이 필요합니다.' }, { status: 401 }),
    };
  }

  const access = await memberAccess(user.email);
  if (!access?.agreed) {
    return {
      email: user.email,
      error: Response.json(
        { error: '개인정보 동의가 필요합니다.' },
        { status: 403 },
      ),
    };
  }
  if (!access.isAdmin) {
    return {
      email: user.email,
      error: Response.json({ error: forbiddenMessage }, { status: 403 }),
    };
  }

  return { email: user.email, error: null };
}
