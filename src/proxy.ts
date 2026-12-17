import type { NextRequest } from 'next/server';

import { updateSession } from '@/utils/supabase/proxy';

export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|.*\\.png$).*)',
    // Admin handlers verify session, consent and role together via requireAdmin().
    '/api/mypage/:path*',
  ],
};
