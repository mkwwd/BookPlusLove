'use client';

import { useRef, useState, type FormEvent } from 'react';

import { Mail, X } from 'lucide-react';

import { EMAIL_REGEX } from '@/lib/validation';

const inputClass =
  'min-h-11 w-full rounded border border-amber-900/25 bg-white px-3 py-2 text-base text-amber-950';
const actionClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded border border-amber-900/25 bg-white px-3 text-sm font-medium text-amber-950 hover:bg-amber-50 disabled:opacity-60';

export default function MemberEmailForm({
  email,
  onChanged,
}: {
  email: string | null;
  onChanged: (email: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const title = email ? '이메일 변경' : '이메일 등록';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setError('');
    if (!candidate) {
      const next = String(fields.get('email') ?? '')
        .trim()
        .toLowerCase();
      if (!EMAIL_REGEX.test(next) || next.length > 254) {
        setError('이메일 주소를 확인해주세요.');
      } else if (next === email) {
        setError('현재와 다른 이메일을 입력해주세요.');
      } else {
        setCandidate(next);
      }
      return;
    }

    setPending(true);
    try {
      const response = await fetch('/api/mypage/email', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: candidate,
          currentPassword: fields.get('currentPassword'),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.error ?? '이메일을 변경하지 못했습니다.');
        setCandidate(null);
        return;
      }
      onChanged(body.email);
      setStatus(
        body.needsLogin
          ? '이메일을 저장했어요. 다시 로그인해 주세요.'
          : '이메일을 저장했어요.',
      );
      dialogRef.current?.close();
    } catch {
      setError('이메일을 변경하지 못했습니다. 다시 시도해주세요.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 wrap-anywhere">{email ?? '미등록'}</span>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-controls="member-email-dialog"
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded px-2 text-sm font-medium text-red-900 hover:bg-red-50"
        onClick={() => {
          setStatus('');
          dialogRef.current?.showModal();
        }}>
        <Mail aria-hidden="true" className="size-4" /> {title}
      </button>
      <dialog
        ref={dialogRef}
        id="member-email-dialog"
        aria-labelledby="member-email-title"
        className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-lg border border-amber-900/20 bg-white p-0 text-amber-950 shadow-lg backdrop:bg-black/40"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          formRef.current?.reset();
          setCandidate(null);
          setError('');
        }}>
        <div className="flex items-center justify-between gap-2 border-b border-amber-900/10 px-5 py-3 sm:px-6">
          <h3 id="member-email-title" className="font-serif text-2xl">
            {title}
          </h3>
          <button
            type="button"
            aria-label="닫기"
            disabled={pending}
            onClick={() => dialogRef.current?.close()}
            className="grid size-11 shrink-0 place-items-center rounded text-amber-900 hover:bg-amber-50 disabled:opacity-60">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <form
          ref={formRef}
          autoComplete="off"
          onSubmit={submit}
          className="px-5 py-5 sm:px-6">
          <fieldset hidden={candidate !== null} className="grid gap-3">
            <label className="grid gap-1.5 text-sm">
              새 이메일
              <input
                type="email"
                name="email"
                autoComplete="off"
                autoFocus
                required
                maxLength={254}
                className={inputClass}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              현재 비밀번호
              <input
                type="password"
                name="currentPassword"
                autoComplete="off"
                required
                className={inputClass}
              />
            </label>
          </fieldset>
          {candidate && (
            <div aria-live="polite" className="space-y-2">
              <p className="text-sm text-amber-800">
                새 이메일 주소를 확인해주세요.
              </p>
              <p className="rounded bg-stone-100 p-3 font-semibold wrap-anywhere">
                {candidate}
              </p>
              <p className="text-sm text-amber-800">
                비밀번호 재설정 메일은 이 주소로 보내요.
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-900">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className={actionClass}
              disabled={pending}
              onClick={() => {
                if (candidate) {
                  setCandidate(null);
                  setError('');
                } else {
                  dialogRef.current?.close();
                }
              }}>
              {candidate ? '다시 입력' : '취소'}
            </button>
            <button
              type="submit"
              disabled={pending}
              className="min-h-11 rounded bg-red-900 px-4 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60">
              {pending ? '저장 중' : candidate ? '저장' : '다음'}
            </button>
          </div>
        </form>
      </dialog>
      {status && (
        <p role="status" className="basis-full text-sm text-emerald-800">
          {status}
        </p>
      )}
    </div>
  );
}
