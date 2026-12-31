import { requireAdmin } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

interface ParishRow {
  parishname: string;
}

interface UserRow {
  id: number;
  user_id: string;
  name: string;
  email: string;
  phone: string;
  birthdate: string | null;
  address: string | null;
  baptismal_name: string | null;
  created_at: string;
  role: string;
  parishes: ParishRow | ParishRow[] | null;
}

export async function GET(request: Request) {
  const { error: authError } =
    await requireAdmin('관리자만 조회할 수 있습니다.');
  if (authError) return authError;

  const memberId = new URL(request.url).searchParams.get('memberId');
  if (
    memberId !== null &&
    (!/^\d+$/.test(memberId) || !Number.isSafeInteger(Number(memberId)))
  ) {
    return Response.json(
      { error: '회원 번호를 확인해 주세요.' },
      { status: 400 },
    );
  }
  const query = supabaseServer
    .from('users')
    .select(
      'id, user_id, name, email, phone, birthdate, address, baptismal_name, created_at, role, parishes(parishname)',
    )
    .order('created_at', { ascending: false });
  if (memberId !== null) query.eq('id', Number(memberId));
  const { data, error } = await query.returns<UserRow[]>();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  const members = (data ?? []).map((row) => {
    const parish = Array.isArray(row.parishes) ? row.parishes[0] : row.parishes;

    return {
      id: row.id,
      userId: row.user_id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      birthdate: row.birthdate,
      address: row.address,
      baptismalName: row.baptismal_name,
      parishName: parish?.parishname ?? null,
      joinedAt: row.created_at,
      role: row.role,
    };
  });

  return Response.json({ members });
}
