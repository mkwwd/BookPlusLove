'use client';

import { useState } from 'react';

import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff, Search, X } from 'lucide-react';

import ConsentStep from '@/components/ConsentStep';
import EmailFields from '@/components/EmailFields';
import ParishSearchModal, {
  SelectedParish,
} from '@/components/ParishSearchModal';
import {
  BIRTH_MONTHS,
  BIRTH_YEARS,
  formatBirthdate,
  getDaysInMonth,
} from '@/lib/birthdate';
import type { Consent } from '@/lib/consent';
import { newUserIdError } from '@/lib/userId';
import { EMAIL_REGEX, formatPhoneNumber, PHONE_REGEX } from '@/lib/validation';

const SPECIAL_CHAR_REGEX = /[^a-zA-Z0-9]/;

interface FormErrors {
  name?: string;
  phone?: string;
  email?: string;
  userId?: string;
  password?: string;
  passwordLength?: string;
  passwordSpecialChar?: string;
  passwordConfirm?: string;
  birthdate?: string;
}

export interface RegisteredMember {
  id: number;
  name: string;
}

export default function MemberRegisterForm({
  onSuccess,
  submitLabel = '회원가입',
  byAdmin = false,
  disableAutofill = false,
}: {
  onSuccess: (member: RegisteredMember) => void;
  submitLabel?: string;
  byAdmin?: boolean;
  disableAutofill?: boolean;
}) {
  const [consent, setConsent] = useState<Consent>();
  const [reviewing, setReviewing] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [parish, setParish] = useState<SelectedParish | null>(null);
  const [isParishModalOpen, setIsParishModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [emailId, setEmailId] = useState('');
  const [emailDomain, setEmailDomain] = useState('');
  const [userId, setUserId] = useState('');
  const [userIdCheckStatus, setUserIdCheckStatus] = useState<
    'idle' | 'available' | 'taken'
  >('idle');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [baptismalName, setBaptismalName] = useState('');
  const hasSensitiveInfo = Boolean(baptismalName.trim() || parish);

  const [errors, setErrors] = useState<FormErrors>({});

  const email = `${emailId}@${emailDomain}`;
  const birthdate = formatBirthdate(birthYear, birthMonth, birthDay);
  const daysInSelectedMonth = getDaysInMonth(birthYear, birthMonth);

  const validatePasswordRequired = (value: string) =>
    !value ? '비밀번호를 입력해주세요' : undefined;

  const validatePasswordLength = (value: string) =>
    value && value.length < 8 ? '8자 이상이어야 합니다' : undefined;

  const validatePasswordSpecialChar = (value: string) =>
    value && !SPECIAL_CHAR_REGEX.test(value)
      ? '특수문자를 포함해야 합니다'
      : undefined;

  const validatePasswordConfirmValue = (pw: string, confirm: string) => {
    if (!confirm) return '비밀번호 확인을 입력해주세요';
    if (pw !== confirm) return '비밀번호가 일치하지 않습니다';
    return undefined;
  };

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {};

    if (!name.trim()) {
      nextErrors.name = '이름을 입력해주세요';
    }

    if (!phone.trim()) {
      nextErrors.phone = '핸드폰번호를 입력해주세요';
    } else if (!PHONE_REGEX.test(phone.trim())) {
      nextErrors.phone = '올바른 핸드폰번호 형식이 아닙니다';
    }

    const emailStarted = emailId.trim() || emailDomain.trim();
    if (emailStarted) {
      if (!emailId.trim() || !emailDomain.trim()) {
        nextErrors.email = '이메일을 마저 입력해주세요';
      } else if (!EMAIL_REGEX.test(email.trim())) {
        nextErrors.email = '올바른 이메일 형식이 아닙니다';
      }
    }

    nextErrors.userId = newUserIdError(userId);
    nextErrors.password = validatePasswordRequired(password);
    nextErrors.passwordLength = validatePasswordLength(password);
    nextErrors.passwordSpecialChar = validatePasswordSpecialChar(password);

    nextErrors.passwordConfirm = validatePasswordConfirmValue(
      password,
      passwordConfirm,
    );

    const birthdateStarted = birthYear || birthMonth || birthDay;
    if (birthdateStarted && (!birthYear || !birthMonth || !birthDay)) {
      nextErrors.birthdate = '생년월일을 마저 입력해주세요';
    }

    return nextErrors;
  };

  const {
    mutate: checkUserId,
    isPending: isCheckingUserId,
    error: userIdCheckError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch(
        `/api/users/check-user-id?userId=${encodeURIComponent(userId)}`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '중복 확인에 실패했습니다.');
      return body.available as boolean;
    },
    onSuccess: (available) => {
      setUserIdCheckStatus(available ? 'available' : 'taken');
    },
  });

  const {
    mutate: registerMember,
    isPending: isSubmitting,
    error: submitError,
  } = useMutation({
    mutationFn: async (consent: Consent) => {
      const res = await fetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...consent,
          byAdmin,
          name,
          phone,
          email: emailId.trim() && emailDomain.trim() ? email : '',
          userId,
          password,
          birthdate,
          baptismalName,
          parishId: parish?.id ?? null,
        }),
      });

      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '회원가입에 실패했습니다.');
      return body as { id: number; name: string };
    },
    onSuccess: (body) => onSuccess({ id: body.id, name: body.name }),
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.values(nextErrors).every((message) => !message)) {
      if (consent) registerMember(consent);
    }
  };

  if (reviewing || !consent) {
    return (
      <ConsentStep
        initial={consent}
        byAdmin={byAdmin}
        hasSensitiveInfo={hasSensitiveInfo}
        onContinue={(choice) => {
          if (!choice.sensitiveConsent) {
            setBaptismalName('');
            setParish(null);
          }
          setConsent(choice);
          setReviewing(false);
        }}
      />
    );
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-xl text-amber-950">
          2단계 · 회원정보 입력
        </h2>
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => setReviewing(true)}
          className="py-2 text-red-900 underline underline-offset-4">
          동의 항목 변경
        </button>
      </div>
      <form
        className="space-y-6"
        autoComplete={disableAutofill ? 'off' : undefined}
        onSubmit={handleSubmit}
        noValidate>
        <div>
          <label className="mb-2 block text-base font-medium text-amber-950">
            이름 <span className="text-red-600">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="이름을 입력해주세요"
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
          {errors.name && (
            <p className="mt-1 text-sm text-red-600">{errors.name}</p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-base font-medium text-amber-950">
            핸드폰번호 <span className="text-red-600">*</span>
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(formatPhoneNumber(e.target.value))}
            placeholder="010-1234-5678"
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
          {errors.phone && (
            <p className="mt-1 text-sm text-red-600">{errors.phone}</p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-base font-medium text-amber-950">
            이메일
          </label>
          <EmailFields
            autoComplete={disableAutofill ? 'off' : undefined}
            emailId={emailId}
            emailDomain={emailDomain}
            onEmailIdChange={setEmailId}
            onEmailDomainChange={setEmailDomain}
          />
          <p className="mt-1.5 text-sm text-amber-800">
            입력해두시면 나중에 비밀번호를 잊어버렸을 때 이메일로 재설정할 수
            있어요. 입력하지 않으면 관리자에게 문의해서 재설정해야 해요.
          </p>
          {errors.email && (
            <p className="mt-1 text-sm text-red-600">{errors.email}</p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-base font-medium text-amber-950">
            아이디 <span className="text-red-600">*</span>
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              value={userId}
              onChange={(e) => {
                const value = e.target.value.toLowerCase();
                setUserId(value);
                setUserIdCheckStatus('idle');
                setErrors((prev) => ({
                  ...prev,
                  userId: newUserIdError(value),
                }));
              }}
              placeholder="대문자 없이 4~12자"
              className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
            />
            <button
              type="button"
              disabled={isCheckingUserId}
              onClick={() => {
                const error = newUserIdError(userId);
                setErrors((prev) => ({ ...prev, userId: error }));
                if (!error) checkUserId();
              }}
              className="flex shrink-0 items-center rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base text-amber-950 hover:bg-amber-50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none disabled:opacity-50">
              {isCheckingUserId ? '확인 중...' : '중복확인'}
            </button>
          </div>
          {errors.userId && (
            <p className="mt-1 text-sm text-red-600">{errors.userId}</p>
          )}
          {userIdCheckStatus === 'available' && (
            <p className="mt-1 text-sm text-green-600">
              사용 가능한 아이디입니다
            </p>
          )}
          {userIdCheckStatus === 'taken' && (
            <p className="mt-1 text-sm text-red-600">
              이미 사용 중인 아이디입니다
            </p>
          )}
          {userIdCheckError && (
            <p className="mt-1 text-sm text-red-600">
              {userIdCheckError.message}
            </p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-base font-medium text-amber-950">
            비밀번호 <span className="text-red-600">*</span>
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete={disableAutofill ? 'new-password' : undefined}
              autoCapitalize={disableAutofill ? 'none' : undefined}
              autoCorrect={disableAutofill ? 'off' : undefined}
              spellCheck={disableAutofill ? false : undefined}
              value={password}
              onChange={(e) => {
                const value = e.target.value;
                setPassword(value);
                setErrors((prev) => ({
                  ...prev,
                  password: validatePasswordRequired(value),
                  passwordLength: validatePasswordLength(value),
                  passwordSpecialChar: validatePasswordSpecialChar(value),
                  passwordConfirm: passwordConfirm
                    ? validatePasswordConfirmValue(value, passwordConfirm)
                    : prev.passwordConfirm,
                }));
              }}
              placeholder="8자 이상, 특수문자 포함"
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
          {errors.password && (
            <p className="mt-1 text-sm text-red-600">{errors.password}</p>
          )}
          {errors.passwordLength && (
            <p className="mt-1 text-sm text-red-600">{errors.passwordLength}</p>
          )}
          {errors.passwordSpecialChar && (
            <p className="mt-1 text-sm text-red-600">
              {errors.passwordSpecialChar}
            </p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-base font-medium text-amber-950">
            비밀번호 확인 <span className="text-red-600">*</span>
          </label>
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete={disableAutofill ? 'new-password' : undefined}
            autoCapitalize={disableAutofill ? 'none' : undefined}
            autoCorrect={disableAutofill ? 'off' : undefined}
            spellCheck={disableAutofill ? false : undefined}
            value={passwordConfirm}
            onChange={(e) => {
              const value = e.target.value;
              setPasswordConfirm(value);
              setErrors((prev) => ({
                ...prev,
                passwordConfirm: validatePasswordConfirmValue(password, value),
              }));
            }}
            placeholder="비밀번호를 다시 입력해주세요"
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
          {errors.passwordConfirm && (
            <p className="mt-1 text-sm text-red-600">
              {errors.passwordConfirm}
            </p>
          )}
        </div>

        <div>
          <label className="mb-2 block text-base font-medium text-amber-950">
            생년월일{' '}
          </label>
          <div className="flex gap-2">
            <select
              value={birthYear}
              onChange={(e) => {
                const value = e.target.value;
                setBirthYear(value);
                if (Number(birthDay) > getDaysInMonth(value, birthMonth)) {
                  setBirthDay('');
                }
              }}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-3 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
              <option value="">년</option>
              {BIRTH_YEARS.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
            <select
              value={birthMonth}
              onChange={(e) => {
                const value = e.target.value;
                setBirthMonth(value);
                if (Number(birthDay) > getDaysInMonth(birthYear, value)) {
                  setBirthDay('');
                }
              }}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-3 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
              <option value="">월</option>
              {BIRTH_MONTHS.map((month) => (
                <option key={month} value={month}>
                  {month}
                </option>
              ))}
            </select>
            <select
              value={birthDay}
              onChange={(e) => setBirthDay(e.target.value)}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-3 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
              <option value="">일</option>
              {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map(
                (day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ),
              )}
            </select>
          </div>
          {errors.birthdate && (
            <p className="mt-1 text-sm text-red-600">{errors.birthdate}</p>
          )}
        </div>

        {consent.sensitiveConsent ? (
          <>
            <div>
              <label className="mb-2 block text-base font-medium text-amber-950">
                세례명 (선택)
              </label>
              <input
                type="text"
                value={baptismalName}
                onChange={(e) => setBaptismalName(e.target.value)}
                placeholder="세례명을 입력해주세요"
                className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-base font-medium text-amber-950">
                본당 (선택)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={parish?.name ?? ''}
                  placeholder="소속 본당을 검색해주세요"
                  className="min-w-0 flex-1 rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                />
                {parish && (
                  <button
                    type="button"
                    aria-label="본당 선택 해제"
                    title="본당 선택 해제"
                    className="px-2 text-amber-950 hover:text-red-900"
                    onClick={() => setParish(null)}>
                    <X className="h-5 w-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsParishModalOpen(true)}
                  className="flex shrink-0 items-center gap-1 rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-base text-amber-950 hover:bg-amber-50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
                  <Search className="h-4 w-4" />
                  검색
                </button>
              </div>
            </div>
          </>
        ) : (
          <p className="text-amber-900">
            세례명과 본당을 입력하려면 ‘동의 항목 변경’에서 민감정보 수집·이용을
            선택해 주세요.
          </p>
        )}

        {submitError && (
          <p className="text-center text-base text-red-600">
            {submitError.message}
          </p>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-red-900 py-3 text-lg font-medium text-white transition hover:bg-red-800 disabled:opacity-50">
          {isSubmitting ? '가입 처리 중...' : submitLabel}
        </button>
      </form>

      {isParishModalOpen && (
        <ParishSearchModal
          onClose={() => setIsParishModalOpen(false)}
          onSelect={(selected) => {
            setParish(selected);
            setIsParishModalOpen(false);
          }}
        />
      )}
    </>
  );
}
