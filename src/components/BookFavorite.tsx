import { supabaseServer } from '@/utils/supabase/server';

// undefined means signed out. A failed lookup must not appear as an unsaved book.
export async function favoriteBookIds(bookIds: number[], memberId?: number) {
  if (memberId === undefined) return undefined;
  try {
    const { data, error } = await supabaseServer
      .from('book_favorites')
      .select('book_id')
      .eq('user_id', memberId)
      .in('book_id', bookIds);
    if (error) return null;
    return data.map((row) => Number(row.book_id));
  } catch {
    return null;
  }
}
