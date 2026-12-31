import { requireAdmin } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ loanId: string }> },
) {
  const { error: authError } =
    await requireAdmin('관리자만 수정할 수 있습니다.');
  if (authError) return authError;

  const { loanId } = await params;
  const loanIdNum = Number(loanId);
  if (!Number.isInteger(loanIdNum) || loanIdNum < 0) {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const dueAt = typeof body?.dueAt === 'string' ? body.dueAt.trim() : '';

  if (!DATE_REGEX.test(dueAt)) {
    return Response.json(
      { error: '반납예정일 형식이 올바르지 않습니다.' },
      { status: 400 },
    );
  }

  const updates: { due_at: string; user_id?: number; memo?: string | null } = {
    due_at: dueAt,
  };
  if (typeof body.memo === 'string') updates.memo = body.memo.trim() || null;

  if (body?.userId !== undefined) {
    const userId = Number(body.userId);
    if (body.userId === null || !Number.isInteger(userId) || userId < 0) {
      return Response.json(
        { error: '대출자를 선택해주세요.' },
        { status: 400 },
      );
    }
    updates.user_id = userId;
  }

  const { data: updated, error: updateError } = await supabaseServer
    .from('loans')
    .update(updates)
    .eq('id', loanIdNum)
    .select('id')
    .maybeSingle();

  if (updateError) {
    return Response.json({ error: updateError.message }, { status: 500 });
  }
  if (!updated) {
    return Response.json(
      { error: '대출 기록을 찾을 수 없습니다.' },
      { status: 404 },
    );
  }

  return Response.json({ ok: true });
}
