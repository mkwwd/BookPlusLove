'use client';

import { useState } from 'react';

import { useMutation } from '@tanstack/react-query';

import { inputClass } from '@/components/EmailFields';
import { formatPhoneNumber, PHONE_REGEX } from '@/lib/validation';

export default function FindIdForm({
  onFound,
}: {
  onFound: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const {
    mutate: findUserId,
    error,
    isPending,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/users/find-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '조회에 실패했습니다.');
      return body.userId as string;
    },
  });

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (isPending || !name.trim()) return;
        findUserId(undefined, { onSuccess: onFound });
      }}>
      <div>
        <label
          htmlFor="find-id-name"
          className="mb-2 block text-base font-medium text-amber-950">
          이름
        </label>
        <input
          id="find-id-name"
          type="text"
          autoCapitalize="none"
          required
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="이름을 입력해주세요"
          className={inputClass}
        />
      </div>

      <div>
        <label
          htmlFor="find-id-phone"
          className="mb-2 block text-base font-medium text-amber-950">
          휴대폰 번호
        </label>
        <input
          id="find-id-phone"
          type="tel"
          autoComplete="tel-national"
          required
          pattern={PHONE_REGEX.source}
          title="휴대폰 번호 11자리를 입력해주세요."
          value={phone}
          onChange={(e) => setPhone(formatPhoneNumber(e.target.value))}
          placeholder="010-1234-5678"
          className={inputClass}
        />
      </div>

      {error && (
        <p role="alert" className="text-center text-base text-red-600">
          {error.message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded bg-red-900 py-3 text-lg font-medium text-white transition hover:bg-red-800 disabled:opacity-50">
        {isPending ? '조회 중...' : '아이디 찾기'}
      </button>
    </form>
  );
}
