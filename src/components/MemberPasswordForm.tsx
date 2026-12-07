'use client';

import { useRef, useState, type FormEvent } from 'react';

import { KeyRound } from 'lucide-react';

import { isValidPassword } from '@/lib/validation';

const inputClass =
  'min-h-11 w-full rounded border border-amber-900/25 bg-white px-3 py-2 text-base text-amber-950';
const actionClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded border border-amber-900/25 bg-white px-3 text-sm font-medium text-amber-950 hover:bg-amber-50 disabled:opacity-60';

export default function MemberPasswordForm() {
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  function close() {
    setOpen(false);
    setError('');
    toggle.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get('currentPassword') ?? '');
    const password = String(fields.get('password') ?? '');
    setError('');
    if (!isValidPassword(password)) {
      setError('새 비밀번호는 8자 이상이며 특수문자를 포함해야 합니다.');
      return;
    }
    if (password !== fields.get('confirm')) {
      setError('새 비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    setPending(true);
    try {
      const response = await fetch('/api/mypage/password', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, password }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(body?.error ?? '비밀번호를 변경하지 못했습니다.');
        return;
      }
      form.reset();
      setSaved(true);
      close();
    } catch {
      setError('비밀번호를 변경하지 못했습니다. 다시 시도해주세요.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby="member-security-heading"
      className="mt-8 border-t border-amber-900/15 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="member-security-heading"
          className="font-serif text-2xl text-amber-950">
          계정 보안
        </h2>
        <button
          ref={toggle}
          type="button"
          className={actionClass}
          aria-expanded={open}
          aria-controls={open ? 'member-password-form' : undefined}
          aria-disabled={pending}
          onClick={() => {
            if (pending) return;
            if (open) close();
            else {
              setSaved(false);
              setOpen(true);
            }
          }}>
          <KeyRound aria-hidden="true" className="size-4" /> 비밀번호 변경
        </button>
      </div>
      {open && (
        <form
          id="member-password-form"
          onSubmit={submit}
          className="mt-4 max-w-2xl">
          <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm text-amber-950 sm:col-span-2">
              현재 비밀번호
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                autoFocus
                required
                className={inputClass}
              />
            </label>
            <label className="grid gap-1.5 text-sm text-amber-950">
              새 비밀번호
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                required
                className={inputClass}
              />
            </label>
            <label className="grid gap-1.5 text-sm text-amber-950">
              새 비밀번호 확인
              <input
                type="password"
                name="confirm"
                autoComplete="new-password"
                required
                className={inputClass}
              />
            </label>
          </fieldset>
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-900">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={pending}
              className={actionClass}
              onClick={close}>
              취소
            </button>
            <button
              type="submit"
              disabled={pending}
              className="min-h-11 rounded bg-red-900 px-4 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60">
              {pending ? '변경 중' : '변경하기'}
            </button>
          </div>
        </form>
      )}
      {saved && (
        <p role="status" className="mt-3 text-sm text-emerald-800">
          비밀번호를 변경했어요.
        </p>
      )}
    </section>
  );
}
