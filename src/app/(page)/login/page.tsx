'use client';

import { useState } from 'react';

import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';

export default function Page1Login() {
  const [showPassword, setShowPassword] = useState(false);
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  // Some password managers ignore autocomplete="off" on page load.
  const [idReady, setIdReady] = useState(false);
  const [passwordReady, setPasswordReady] = useState(false);

  const {
    mutate: login,
    isPending,
    error,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, password }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '로그인에 실패했습니다.');
    },
    onSuccess: () => {
      // Full navigation so the root layout (Header) re-reads the session
      // cookie on the server instead of reusing the pre-login client render.
      const bookId = new URLSearchParams(window.location.search).get('book');
      window.location.href =
        bookId && /^\d+$/.test(bookId) ? `/?book=home-${bookId}` : '/';
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId.trim() || !password) return;
    login();
  };

  return (
    <div className="page-bg min-h-screen">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <div className="rounded-lg border border-amber-900/20 bg-white/70 p-6 shadow-sm backdrop-blur-sm sm:p-8">
          <div className="mb-8 text-center">
            <div className="my-10 flex justify-center">
              <div className="relative h-20 w-20">
                <Image
                  src="/image/logo.png"
                  alt="로고"
                  fill
                  priority
                  className="object-contain"
                />
              </div>
            </div>
            <div className="mb-2 font-serif text-4xl text-amber-900">
              책더하기사랑도서관
            </div>
          </div>

          <form
            className="space-y-6"
            onSubmit={handleSubmit}
            autoComplete="off"
            noValidate>
            <div>
              <label
                htmlFor="login-id"
                className="mb-2 block text-base font-medium text-amber-950">
                아이디
              </label>
              <input
                id="login-id"
                type="text"
                readOnly={!idReady}
                onPointerDown={() => setIdReady(true)}
                onFocus={() => setIdReady(true)}
                autoCapitalize="none"
                spellCheck={false}
                autoComplete="off"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="아이디를 입력해주세요"
                className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="login-password"
                className="mb-2 block text-base font-medium text-amber-950">
                비밀번호
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  readOnly={!passwordReady}
                  onPointerDown={() => setPasswordReady(true)}
                  onFocus={() => setPasswordReady(true)}
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="비밀번호를 입력해주세요"
                  className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute top-3 right-3 cursor-pointer text-amber-950 hover:text-red-800">
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" />
                  ) : (
                    <Eye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-center text-base text-red-600">
                {error.message}
              </p>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="w-full rounded bg-red-900 py-3 text-lg font-medium text-white transition hover:bg-red-800 disabled:opacity-50">
              {isPending ? '로그인 중...' : '로그인'}
            </button>

            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-base text-amber-800">
              <Link
                href="/register"
                className="whitespace-nowrap hover:text-amber-950 hover:underline">
                회원가입
              </Link>
              <span>|</span>
              <Link
                href="/find?tab=id"
                className="whitespace-nowrap hover:text-amber-950 hover:underline">
                아이디 찾기
              </Link>
              <span>|</span>
              <Link
                href="/find?tab=password"
                className="whitespace-nowrap hover:text-amber-950 hover:underline">
                비밀번호 찾기
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
