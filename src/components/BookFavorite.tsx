import FavoriteBookButton from '@/components/FavoriteBookButton';
import { currentMember } from '@/utils/supabase/mypage';
import { supabaseServer } from '@/utils/supabase/server';

export default async function BookFavorite({ bookId }: { bookId: number }) {
  let saved: boolean;
  try {
    const member = await currentMember();
    if (!member) return null;
    const { data, error } = await supabaseServer
      .from('book_favorites')
      .select('book_id')
      .eq('user_id', member.id)
      .eq('book_id', bookId)
      .maybeSingle();
    if (error) return null;
    saved = !!data;
  } catch {
    return null;
  }
  return <FavoriteBookButton bookId={bookId} initialSaved={saved} />;
}
