import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { memberAccess } from './consent';

export async function updateSession(request: NextRequest) {
  const updates: { name: string; value: string; options: CookieOptions }[] = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          updates.push(...cookiesToSet);
        },
      },
    },
  );

  // Refresh the session cookie if needed; the main page is public and
  // no longer requires a redirect for logged-out visitors.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Already-logged-in users shouldn't see the login/signup/find-account
  // forms again. /reset-password is excluded: it's where the password
  // recovery email links to, and must stay reachable even if this browser
  // still has an older session cookie — that page gates itself on the
  // PASSWORD_RECOVERY auth event instead.
  const AUTH_ONLY_PATHS = ['/login', '/register', '/find'];
  const path = request.nextUrl.pathname;
  const status = user?.email ? await memberAccess(user.email) : null;
  let response: NextResponse;
  if (
    user?.email &&
    !status?.agreed &&
    !['/consent', '/privacy', '/reset-password'].includes(path)
  ) {
    response = path.startsWith('/api/')
      ? NextResponse.json(
          { error: '개인정보 동의가 필요합니다.' },
          { status: 403 },
        )
      : NextResponse.redirect(new URL('/consent', request.url));
  } else if (user && AUTH_ONLY_PATHS.includes(path)) {
    response = NextResponse.redirect(new URL('/', request.url));
  } else {
    // Overwrite any incoming value. This is for navigation display, never authorization.
    const headers = new Headers(request.headers);
    headers.set(
      'x-library-navigation',
      !user ? 'guest' : status?.isAdmin ? 'admin' : 'member',
    );
    response = NextResponse.next({ request: { headers } });
  }

  for (const { name, value, options } of updates)
    response.cookies.set(name, value, options);
  return response;
}
