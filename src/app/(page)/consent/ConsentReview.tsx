'use client';

import { useState } from 'react';

import ConsentStep from '@/components/ConsentStep';

export default function ConsentReview({
  hasSensitiveInfo,
}: {
  hasSensitiveInfo?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(url: string, body?: object) {
    setPending(true);
    setError('');
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      window.location.replace(body ? '/' : '/login');
    } catch {
      setError('요청을 처리하지 못했습니다. 새로고침 후 다시 시도해 주세요.');
      setPending(false);
    }
  }
  return (
    <>
      {hasSensitiveInfo === undefined ? (
        <p>동의 이력을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.</p>
      ) : (
        <ConsentStep
          existing
          hasSensitiveInfo={hasSensitiveInfo}
          pending={pending}
          onContinue={(choice, clear) =>
            submit('/api/consent', { ...choice, clear })
          }
        />
      )}
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => submit('/api/logout')}
        className="mt-5 w-full py-2 text-amber-900 underline underline-offset-4">
        로그아웃
      </button>
    </>
  );
}
