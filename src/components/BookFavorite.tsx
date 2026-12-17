import FavoriteBookButton from '@/components/FavoriteBookButton';
import { supabaseServer } from '@/utils/supabase/server';

export default async function BookFavorite({
  bookId,
  memberId,
}: {
  bookId: number;
  memberId: number;
}) {
  let saved: boolean;
  try {
    const { data, error } = await supabaseServer
      .from('book_favorites')
      .select('book_id')
      .eq('user_id', memberId)
      .eq('book_id', bookId)
      .maybeSingle();
    if (error) return null;
    saved = !!data;
  } catch {
    return null;
  }
  return <FavoriteBookButton bookId={bookId} initialSaved={saved} />;
}
