'use client';

import { Suspense, useState } from 'react';

import { ArrowRight, Check, CircleCheck, Copy } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import FindIdForm from './components/FindIdForm';
import FindPasswordForm from './components/FindPasswordForm';

function IdResult({ userId }: { userId: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <section className="space-y-5 text-center sm:space-y-6">
      <h1 className="flex items-center justify-center gap-2 font-serif text-lg leading-snug break-keep text-amber-950 sm:text-xl">
        <CircleCheck
          aria-hidden="true"
          className="size-6 shrink-0 text-red-900"
        />
        아이디를 찾았습니다
      </h1>
      <div className="rounded-md bg-red-900/[0.04] px-3 py-4 sm:py-5">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <strong
            role="status"
            className="min-w-0 text-2xl break-all text-red-900 select-all sm:text-3xl">
            <span className="sr-only select-none">회원 아이디: </span>
            {userId}
          </strong>
          <button
            type="button"
            onClick={copyId}
            aria-label="아이디 복사"
            title="아이디 복사"
            className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded text-sm font-medium text-amber-950 transition-colors hover:bg-red-900/5 focus-visible:outline-2 focus-visible:outline-red-900 active:bg-red-900/10 sm:w-20">
            {status === 'copied' ? <Check size={17} /> : <Copy size={17} />}
            <span aria-live="polite" className="sr-only sm:not-sr-only">
              {status === 'copied' ? '복사됨' : '복사'}
            </span>
          </button>
        </div>
        {status === 'failed' && (
          <p role="alert" className="mt-2 text-sm text-red-800">
            아이디를 선택해 직접 복사해주세요.
          </p>
        )}
      </div>
      <Link
        href="/login"
        className="flex min-h-12 items-center justify-center gap-2 rounded bg-red-900 px-3 py-3 text-base font-medium text-white transition-colors hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 active:bg-red-950">
        로그인으로 돌아가기 <ArrowRight size={18} aria-hidden="true" />
      </Link>
    </section>
  );
}

function FindTabs() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'password' ? 'password' : 'id';
  const [activeTab, setActiveTab] = useState<'id' | 'password'>(initialTab);
  const [foundId, setFoundId] = useState('');
  const loginLink = (
    <Link
      href="/login"
      className="mt-6 block text-center text-base text-amber-800 hover:text-amber-950 hover:underline">
      로그인으로 돌아가기
    </Link>
  );

  return (
    <div className="page-bg min-h-screen">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <div className="rounded-lg border border-amber-900/20 bg-white/70 p-6 shadow-sm backdrop-blur-sm sm:p-8">
          <div className="mb-8 flex">
            <button
              type="button"
              onClick={() => setActiveTab('id')}
              className={`flex-1 border-b-2 pb-3 text-center font-serif text-xl ${
                activeTab === 'id'
                  ? 'border-red-900 text-amber-950'
                  : 'border-amber-900/20 text-amber-900/50'
              }`}>
              아이디 찾기
            </button>
            <button
              type="button"
              onClick={() => {
                setFoundId('');
                setActiveTab('password');
              }}
              className={`flex-1 border-b-2 pb-3 text-center font-serif text-xl ${
                activeTab === 'password'
                  ? 'border-red-900 text-amber-950'
                  : 'border-amber-900/20 text-amber-900/50'
              }`}>
              비밀번호 찾기
            </button>
          </div>

          {foundId ? (
            <IdResult userId={foundId} />
          ) : activeTab === 'id' ? (
            <FindIdForm onFound={setFoundId} />
          ) : (
            <FindPasswordForm />
          )}
          {!foundId && loginLink}
        </div>
      </div>
    </div>
  );
}

export default function FindPage() {
  return (
    <Suspense fallback={null}>
      <FindTabs />
    </Suspense>
  );
}
