'use client';

import { Suspense, useEffect, useRef, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Barcode, ScanLine, Search, SquarePen } from 'lucide-react';
import { useSearchParams } from 'next/navigation';

import BorrowerDialog from '@/components/BorrowerDialog';
import MemberRegisterForm from '@/components/MemberRegisterForm';
import Modal from '@/components/Modal';
import { useHorizontalWheel } from '@/hooks/useHorizontalWheel';
import {
  fetchLoanPage,
  loanStatus,
  STATUS_STYLE,
  todayString,
  type LoanInfo,
  type LoanRow,
} from '@/lib/adminLoans';
import { categoryGroupLabel } from '@/lib/bookCategory';
import { BOOK_COPY_STATUS_STYLE } from '@/lib/bookCopy';
import {
  loanDates,
  loanStatuses,
  shiftDay,
  type LoanDate,
  type LoanStatus,
} from '@/lib/loanPeriod';
import { loanDay } from '@/lib/mypage';
import { isValidRegNo, normalizeRegNoInput } from '@/lib/regNo';
import { supabase } from '@/utils/supabase/client';

import CameraScanner from '../books/new/CameraScanner';
import ManualBookEntryForm, {
  type BookCategory,
  type ScannedBook,
} from '../books/new/ManualBookEntryForm';

interface CopyInfo {
  id: number;
  regNo: string;
  status: string;
  bookId: number;
}

interface BookInfo {
  id: number;
  title: string;
  author: string | null;
  cover_url: string | null;
}

interface BorrowerInfo {
  id: number;
  name: string;
  phone: string | null;
}

type SelectedBorrower = { id: number; name: string };

type ScanResult =
  | { status: 'not_found'; regNo: string }
  | { status: 'available'; copy: CopyInfo; book: BookInfo }
  | {
      status: 'on_loan';
      copy: CopyInfo;
      book: BookInfo;
      loan: LoanInfo;
      borrower: BorrowerInfo;
    }
  | { status: 'unavailable'; copy: CopyInfo; book: BookInfo };

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next.toISOString().slice(0, 10);
}

function BorrowerPicker({
  selected,
  onSelect,
  initialFocus = false,
}: {
  initialFocus?: boolean;
  selected: SelectedBorrower | null;
  onSelect: (borrower: SelectedBorrower | null) => void;
}) {
  const [name, setName] = useState(selected?.name ?? '');
  const [searchTerm, setSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);

  useEffect(() => {
    const timeout = setTimeout(() => {
      const term = name.trim();
      setSearchTerm(selected ? '' : term);
    }, 300);
    return () => clearTimeout(timeout);
  }, [name, selected]);

  const { data: suggestions = [] } = useQuery({
    queryKey: ['borrower-search', searchTerm],
    queryFn: async () => {
      const res = await fetch(
        `/api/admin/users/search?q=${encodeURIComponent(searchTerm)}`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '검색에 실패했습니다.');
      return body.users as (BorrowerInfo & { parishName: string | null })[];
    },
    enabled: searchTerm.length > 0,
  });

  const handleSelect = (borrower: SelectedBorrower) => {
    setName(borrower.name);
    onSelect(borrower);
    setSearchTerm('');
    setIsDropdownOpen(false);
  };

  return (
    <div className="relative">
      <label className="mb-1.5 block text-base font-medium text-amber-950">
        대출자
      </label>
      <input
        type="text"
        data-initial-focus={initialFocus || undefined}
        aria-label="대출자"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          onSelect(null);
          setIsDropdownOpen(true);
        }}
        onFocus={() => setIsDropdownOpen(true)}
        onBlur={() => setIsDropdownOpen(false)}
        placeholder="이름으로 회원 검색"
        className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
      />
      {selected ? (
        <p className="mt-1.5 text-sm text-amber-800">✓ 회원과 연결됨</p>
      ) : (
        isDropdownOpen &&
        suggestions.length > 0 && (
          <ul className="absolute z-10 mt-1 max-h-44 w-full overflow-y-auto rounded border border-amber-900/20 bg-white shadow-md">
            {suggestions.map((borrower) => (
              <li key={borrower.id}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(borrower);
                  }}
                  className="hover:bg-petal-50 block w-full px-4 py-2 text-left text-base">
                  {borrower.name}
                  {borrower.phone && (
                    <span className="ml-2 text-sm text-amber-700/70">
                      {borrower.phone}
                    </span>
                  )}
                  <span className="ml-2 text-sm break-keep text-amber-800">
                    ({borrower.parishName ?? '본당없음'})
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      {!selected && (
        <button
          type="button"
          onClick={() => setIsMemberModalOpen(true)}
          className="mt-2 text-sm text-amber-800 underline hover:text-amber-950">
          회원이 아닌가요? 지금 회원등록
        </button>
      )}

      {isMemberModalOpen && (
        <Modal
          nativeDialog={initialFocus}
          title="회원 등록"
          onClose={() => setIsMemberModalOpen(false)}>
          <MemberRegisterForm
            byAdmin
            disableAutofill
            submitLabel="등록하고 대출자로 선택"
            onSuccess={(member) => {
              handleSelect(member);
              setIsMemberModalOpen(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function LoanMemo({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-base font-medium text-amber-950">
      메모
      <textarea
        rows={2}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="관리자만 볼 수 있는 메모를 입력해주세요 (선택)"
        className="mt-1.5 block w-full resize-y rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base font-normal placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
      />
    </label>
  );
}

function LoanManageModal({
  loan,
  onClose,
  onChanged,
}: {
  loan: LoanRow;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [dueAt, setDueAt] = useState(loan.dueAt);
  const [memo, setMemo] = useState(loan.memo ?? '');
  const bumpDueAt = (days: number) => {
    const base =
      dueAt && !Number.isNaN(new Date(dueAt).getTime())
        ? new Date(dueAt)
        : new Date();
    setDueAt(addDays(base, days));
  };
  const [selectedBorrower, setSelectedBorrower] =
    useState<SelectedBorrower | null>(
      loan.borrowerId != null
        ? { id: loan.borrowerId, name: loan.borrowerName }
        : null,
    );

  const {
    mutate: save,
    isPending: isSaving,
    error: saveError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/loans/${loan.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dueAt, userId: selectedBorrower?.id, memo }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '수정에 실패했습니다.');
    },
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });

  const {
    mutate: processReturn,
    isPending: isReturning,
    error: returnError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/admin/loans/return', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loanId: loan.id }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '반납 처리에 실패했습니다.');
    },
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });

  const {
    mutate: unreturn,
    isPending: isUnreturning,
    error: unreturnError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/loans/${loan.id}/unreturn`, {
        method: 'POST',
      });
      const body = await res.json();
      if (!res.ok)
        throw new Error(body.error ?? '대출중으로 되돌리는데 실패했습니다.');
    },
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });

  if (loan.returnedAt) {
    return (
      <div className="space-y-4">
        <p className="text-base text-amber-950">
          <strong>{loan.title}</strong> ({loan.regNo})
        </p>
        <p className="text-base text-amber-800">
          이미 반납 처리된 대출입니다. 반납예정일이나 대출자를 수정하려면 먼저
          대출중 상태로 되돌려주세요.
        </p>

        {loan.memo && (
          <p className="wrap-anywhere whitespace-pre-wrap text-amber-950">
            메모 · {loan.memo}
          </p>
        )}
        {unreturnError && (
          <p className="text-sm text-red-600">{unreturnError.message}</p>
        )}
        <button
          type="button"
          disabled={isUnreturning}
          onClick={() => unreturn()}
          className="hover:bg-petal-50 w-full rounded border border-amber-900/30 bg-white px-5 py-2.5 text-base font-medium text-amber-950 transition disabled:opacity-50">
          {isUnreturning ? '되돌리는 중...' : '대출중으로 되돌리기'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-base text-amber-950">
        <strong>{loan.title}</strong> ({loan.regNo})
      </p>

      <div>
        <label className="mb-1.5 block text-base font-medium text-amber-950">
          반납예정일
        </label>
        <input
          type="date"
          value={dueAt}
          onChange={(e) => setDueAt(e.target.value)}
          className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
        />
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => bumpDueAt(1)}
            className="hover:bg-petal-50 rounded border border-amber-900/20 px-3 py-1.5 text-sm text-amber-800 transition">
            +1일
          </button>
          <button
            type="button"
            onClick={() => bumpDueAt(7)}
            className="hover:bg-petal-50 rounded border border-amber-900/20 px-3 py-1.5 text-sm text-amber-800 transition">
            +7일
          </button>
        </div>
      </div>

      <BorrowerPicker
        selected={selectedBorrower}
        onSelect={setSelectedBorrower}
      />

      <LoanMemo value={memo} onChange={setMemo} />
      {saveError && <p className="text-sm text-red-600">{saveError.message}</p>}
      <button
        type="button"
        disabled={!selectedBorrower || !dueAt || isSaving}
        onClick={() => save()}
        className="w-full rounded bg-red-900 px-5 py-2.5 text-base font-medium text-white transition hover:bg-red-800 disabled:opacity-50">
        {isSaving ? '수정 중...' : '수정하기'}
      </button>

      <div className="border-t border-amber-900/10 pt-4">
        {returnError && (
          <p className="mb-2 text-sm text-red-600">{returnError.message}</p>
        )}
        <button
          type="button"
          disabled={isReturning}
          onClick={() => processReturn()}
          className="hover:bg-petal-50 w-full rounded border border-amber-900/30 bg-white px-5 py-2.5 text-base font-medium text-amber-950 transition disabled:opacity-50">
          {isReturning ? '반납 처리 중...' : '반납 처리'}
        </button>
      </div>
    </div>
  );
}

export default function AdminLoansPage() {
  return (
    <Suspense fallback={null}>
      <LoansContent />
    </Suspense>
  );
}

function LoansContent() {
  const status = useSearchParams().get('status');
  const statusFilter = loanStatuses.find((key) => key === status) ?? 'all';
  function setStatusFilter(next: LoanStatus) {
    const url = new URL(window.location.href);
    if (next === 'all') url.searchParams.delete('status');
    else url.searchParams.set('status', next);
    window.history.replaceState(null, '', url);
  }
  const [regNoInput, setRegNoInput] = useState('');
  const scanInput = useRef<HTMLInputElement>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [dueAt, setDueAt] = useState('');
  const [memo, setMemo] = useState('');
  const [selectedBorrower, setSelectedBorrower] =
    useState<SelectedBorrower | null>(null);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState<LoanDate>('loaned_at');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [page, setPage] = useState(1);
  const invalidRange = !!start && !!end && start > end;
  const queryClient = useQueryClient();
  const refetchLoans = () =>
    queryClient.invalidateQueries({ queryKey: ['admin-loans'] });
  const changeRange = (from: string, to: string) => {
    setStart(from);
    setEnd(to);
    setPage(1);
  };
  useEffect(() => {
    if (searchText.trim() === search) return;
    const timer = setTimeout(() => {
      setSearch(searchText.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText, search]);
  const [managingLoan, setManagingLoan] = useState<LoanRow | null>(null);
  const [viewingBorrower, setViewingBorrower] =
    useState<SelectedBorrower | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ['book-categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('book_categories')
        .select('code, label, main_code, book_category_groups(label)')
        .order('code');
      if (error) throw error;
      return data.map((row) => ({
        ...row,
        main_label: categoryGroupLabel(row),
      })) as BookCategory[];
    },
  });

  const {
    mutate: scanRegNo,
    data: scanResult,
    isPending: isScanning,
    error: scanError,
    reset: resetScan,
  } = useMutation({
    mutationFn: async (regNo: string) => {
      const res = await fetch(
        `/api/admin/loans/scan?regNo=${encodeURIComponent(regNo)}`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '조회에 실패했습니다.');
      return body as ScanResult;
    },
    onSuccess: (result) => {
      setSelectedBorrower(null);
      setMemo('');
      if (result.status === 'available') {
        setDueAt(addDays(new Date(), 14));
      }
      if (result.status === 'not_found') {
        setIsBookModalOpen(true);
      }
    },
  });

  const handleScan = (rawRegNo?: string) => {
    const input = normalizeRegNoInput(rawRegNo ?? regNoInput).trim();
    const regNo =
      rawRegNo === undefined && /^\d{1,6}$/.test(input)
        ? `MB${input.padStart(6, '0')}`
        : input;
    if (!regNo || isScanning) return;
    if (!isValidRegNo(regNo)) {
      setRegNoInput(regNo);
      return;
    }
    setRegNoInput(regNo);
    scanRegNo(regNo);
  };

  const {
    data: loansData,
    error: listError,
    refetch,
    isLoading: isLoansLoading,
  } = useQuery({
    queryKey: ['admin-loans', date, start, end, page, search, statusFilter],
    enabled: !invalidRange,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        date,
        start,
        end,
        page: String(page),
        q: search,
        status: statusFilter,
      });
      return fetchLoanPage(params, signal);
    },
  });

  const {
    mutate: registerBookAndContinue,
    isPending: isRegisteringBook,
    error: registerBookError,
  } = useMutation({
    mutationFn: async (book: ScannedBook) => {
      let coverUrl = book.coverUrl;
      if (book.coverFile) {
        const formData = new FormData();
        formData.append('file', book.coverFile);
        const coverRes = await fetch('/api/admin/books/cover', {
          method: 'POST',
          body: formData,
        });
        const coverBody = await coverRes.json();
        if (!coverRes.ok) {
          throw new Error(coverBody.error ?? '표지 업로드에 실패했습니다.');
        }
        coverUrl = coverBody.url;
      }

      const res = await fetch('/api/admin/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          books: [{ ...book, coverUrl, coverFile: undefined }],
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '등록에 실패했습니다.');
      if (body.failed?.length > 0) {
        throw new Error(body.failed[0].error);
      }
      return book.regNo;
    },
    onSuccess: (regNo) => {
      setIsBookModalOpen(false);
      scanRegNo(regNo);
    },
  });

  const {
    mutate: checkout,
    isPending: isCheckingOut,
    error: checkoutError,
    reset: resetCheckout,
  } = useMutation({
    mutationFn: async () => {
      if (scanResult?.status !== 'available' || !selectedBorrower) return;
      const res = await fetch('/api/admin/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookCopyId: scanResult.copy.id,
          userId: selectedBorrower.id,
          dueAt,
          memo,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '대출 처리에 실패했습니다.');
    },
    onSuccess: finishTransaction,
  });

  const {
    mutate: processReturn,
    isPending: isReturning,
    error: returnError,
    reset: resetReturn,
  } = useMutation({
    mutationFn: async (loanId: number) => {
      const res = await fetch('/api/admin/loans/return', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loanId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '반납 처리에 실패했습니다.');
    },
    onSuccess: finishTransaction,
  });

  function closeScan() {
    resetScan();
    resetCheckout();
    resetReturn();
    setRegNoInput('');
    requestAnimationFrame(() => scanInput.current?.focus());
  }

  function finishTransaction() {
    closeScan();
    void refetchLoans();
  }

  const transaction =
    scanResult?.status === 'available' || scanResult?.status === 'on_loan'
      ? scanResult
      : null;
  const processing = isCheckingOut || isReturning;
  const transactionError =
    transaction?.status === 'available' ? checkoutError : returnError;

  const today = todayString();
  const visibleLoans = (loansData?.loans ?? []).map((loan) => {
    return { ...loan, computedStatus: loanStatus(loan, today) };
  });
  const monthStart = today.slice(0, 8) + '01';
  const nextMonth = shiftDay(monthStart, 31).slice(0, 8) + '01';
  const presets = [
    ['전체 기간', '', ''],
    ['오늘', today, today],
    ['최근 7일', shiftDay(today, -6), today],
    ['이번 달', monthStart, shiftDay(nextMonth, -1)],
  ];
  const dateStyle =
    'h-11 min-w-0 rounded border border-amber-900/25 bg-white px-2 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30';

  const scrollRef = useHorizontalWheel();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-3xl text-amber-950">대출/대여 관리</h2>
      </div>

      <div className="rounded-lg border border-amber-900/20 bg-white/40 p-6 shadow-sm backdrop-blur-sm">
        <label className="mb-1.5 flex items-center gap-1.5 text-base font-medium text-amber-950">
          <Barcode className="h-4 w-4" />
          등록번호 스캔
        </label>
        <div className="flex gap-2">
          <input
            ref={scanInput}
            type="text"
            value={regNoInput}
            onChange={(e) => {
              if ((e.nativeEvent as InputEvent).isComposing) {
                setRegNoInput(e.target.value);
                return;
              }
              setRegNoInput(normalizeRegNoInput(e.target.value));
            }}
            onCompositionEnd={(e) =>
              setRegNoInput(normalizeRegNoInput(e.currentTarget.value))
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleScan();
              }
            }}
            placeholder="바코드 스캔 또는 숫자 1~6자리 입력 (예: 1027)"
            className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
          <button
            type="button"
            disabled={isScanning}
            onClick={() => handleScan()}
            className="shrink-0 rounded bg-amber-900/90 px-5 py-2.5 text-base font-medium text-white transition hover:bg-amber-900 disabled:opacity-50">
            {isScanning ? '조회 중...' : '조회'}
          </button>
        </div>
        {scanError && (
          <p className="mt-1.5 text-sm text-red-600">{scanError.message}</p>
        )}

        {!isCameraOpen && (
          <button
            type="button"
            onClick={() => setIsCameraOpen(true)}
            className="hover:bg-petal-50 mt-3 flex items-center gap-1.5 rounded border border-amber-900/30 bg-white/50 px-4 py-2.5 text-base text-amber-950 transition">
            <ScanLine className="h-4 w-4" />
            카메라로 스캔
          </button>
        )}
        {isCameraOpen && (
          <div className="mt-3">
            <CameraScanner
              onDetected={(regNo) => {
                handleScan(regNo);
                setIsCameraOpen(false);
              }}
              onClose={() => setIsCameraOpen(false)}
              validate={isValidRegNo}
              invalidMessage={(code) =>
                `등록번호 바코드가 아닙니다 (${code}). MB로 시작하는 등록번호 바코드를 비춰주세요.`
              }
            />
          </div>
        )}

        {scanResult?.status === 'not_found' && (
          <div className="border-petal-400 border-l-petal-600 bg-petal-200 text-petal-800 mt-4 rounded-lg border border-l-4 px-5 py-3 text-base">
            <p>
              등록번호 &quot;{scanResult.regNo}&quot;는 등록되지 않은 책이에요.
            </p>
            <button
              type="button"
              onClick={() => setIsBookModalOpen(true)}
              className="mt-2 rounded bg-red-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-800">
              지금 등록하고 대출 진행하기
            </button>
          </div>
        )}

        {scanResult?.status === 'unavailable' && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-5 py-3 text-base text-red-700">
            &quot;{scanResult.book.title}&quot; ({scanResult.copy.regNo})은(는)
            현재 상태가 &quot;{scanResult.copy.status}&quot;라서 대출할 수
            없어요.
          </div>
        )}
      </div>

      {transaction && (
        <Modal
          nativeDialog
          title={transaction.status === 'available' ? '도서 대출' : '도서 반납'}
          onClose={closeScan}
          busy={processing}
          footer={
            <>
              <button
                type="button"
                disabled={processing}
                onClick={closeScan}
                className="hover:bg-petal-50 rounded border border-amber-900/25 px-5 py-2.5 text-amber-950 disabled:opacity-50">
                취소
              </button>
              <button
                type="button"
                disabled={
                  processing ||
                  (transaction.status === 'available' &&
                    (!selectedBorrower || !dueAt))
                }
                onClick={() =>
                  transaction.status === 'available'
                    ? checkout()
                    : processReturn(transaction.loan.id)
                }
                className="rounded bg-red-900 px-5 py-2.5 font-medium text-white transition hover:bg-red-800 disabled:opacity-50">
                {transaction.status === 'available' ? '대출' : '반납'} 처리
                {processing && ' 중...'}
              </button>
            </>
          }>
          <div className="space-y-5">
            <div className="border-b border-amber-900/10 pb-4">
              <p className="text-xl font-semibold wrap-anywhere text-amber-950">
                {transaction.book.title}
              </p>
              <div className="mt-2 flex items-center gap-3 text-sm text-amber-800">
                {transaction.copy.regNo}
                <span
                  className={`rounded px-2 py-1 font-medium ${BOOK_COPY_STATUS_STYLE[transaction.copy.status]}`}>
                  {transaction.copy.status}
                </span>
              </div>
            </div>
            {transaction.status === 'available' ? (
              <>
                <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <BorrowerPicker
                    initialFocus
                    selected={selectedBorrower}
                    onSelect={setSelectedBorrower}
                  />
                  <label>
                    <span className="mb-1.5 block text-base font-medium text-amber-950">
                      반납예정일
                    </span>
                    <input
                      type="date"
                      value={dueAt}
                      onChange={(e) => setDueAt(e.target.value)}
                      className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none sm:w-auto"
                    />
                  </label>
                </div>
                <LoanMemo value={memo} onChange={setMemo} />
              </>
            ) : (
              <div className="space-y-3 text-amber-950">
                <p>
                  대출자 <strong>{transaction.borrower.name}</strong>
                </p>
                <p>
                  대출일 {loanDay(transaction.loan.loanedAt)} · 반납예정일{' '}
                  {transaction.loan.dueAt}
                </p>
                {transaction.loan.memo && (
                  <p className="rounded bg-amber-50 p-3 wrap-anywhere whitespace-pre-wrap">
                    메모 · {transaction.loan.memo}
                  </p>
                )}
              </div>
            )}
            {transactionError && (
              <p role="alert" className="text-sm text-red-600">
                {transactionError.message}
              </p>
            )}
          </div>
        </Modal>
      )}

      <div id="loan-list" className="scroll-mt-40 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="기간 기준"
            value={date}
            onChange={(e) => {
              setDate(e.target.value as LoanDate);
              setStatusFilter('all');
              setPage(1);
            }}
            className={dateStyle}>
            {Object.entries(loanDates).map(([value, label]) => (
              <option key={value} value={value}>
                {label} 기준
              </option>
            ))}
          </select>
          <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:w-auto">
            <input
              aria-label="시작일"
              type="date"
              value={start}
              onChange={(e) => changeRange(e.target.value, end)}
              className={dateStyle}
            />
            <span aria-hidden="true">~</span>
            <input
              aria-label="종료일"
              type="date"
              value={end}
              onChange={(e) => changeRange(start, e.target.value)}
              className={dateStyle}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {presets.map(([label, from, to]) => (
              <button
                type="button"
                key={label}
                aria-pressed={start === from && end === to}
                onClick={() => changeRange(from, to)}
                className="hover:bg-petal-50 min-h-10 rounded border border-amber-900/20 bg-white px-2.5 text-sm text-amber-950 aria-pressed:border-red-900 aria-pressed:bg-red-50 aria-pressed:text-red-900">
                {label}
              </button>
            ))}
          </div>
        </div>
        {invalidRange && (
          <p role="alert" className="text-sm text-red-800">
            종료일을 시작일과 같거나 이후로 선택해 주세요.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {loanStatuses.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                onClick={() => {
                  setStatusFilter(key);
                  setPage(1);
                }}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                  statusFilter === key
                    ? 'bg-red-900 text-white'
                    : 'hover:bg-petal-50 border border-amber-900/30 bg-white/40 text-amber-950'
                }`}>
                {key === 'all' ? '전체' : key} (
                {loansData?.statusCounts[key] ?? '-'})
              </button>
            ))}
          </div>

          <div className="relative w-full sm:max-w-sm">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-amber-950" />
            <input
              type="text"
              value={searchText}
              maxLength={200}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="도서명 또는 회원명 검색"
              className="w-full rounded border border-amber-900/30 bg-white/40 py-2.5 pr-4 pl-9 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/20 focus:outline-none"
            />
          </div>
        </div>
      </div>
      <div
        ref={scrollRef}
        className="scrollbar-visible max-h-[70vh] max-w-full overflow-auto rounded-lg border border-amber-900/20 bg-white/40 shadow-sm backdrop-blur-sm">
        <table className="w-full min-w-max text-left text-base whitespace-nowrap">
          <thead className="border-b border-amber-900/20 text-amber-800">
            <tr>
              <th className="px-5 py-3 font-medium">등록번호</th>
              <th className="px-5 py-3 font-medium">도서명</th>
              <th className="px-5 py-3 font-medium">대출자</th>
              <th className="px-5 py-3 font-medium">대출일</th>
              <th className="px-5 py-3 font-medium">반납예정일</th>
              <th className="px-5 py-3 font-medium">반납일</th>
              <th className="px-5 py-3 font-medium">상태</th>
              <th className="px-5 py-3 font-medium">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-900/10">
            {invalidRange ? null : listError ? (
              <tr>
                <td colSpan={8} className="px-5 py-8 text-center text-red-800">
                  {listError.message}{' '}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => void refetch()}>
                    다시 시도
                  </button>
                </td>
              </tr>
            ) : isLoansLoading ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-5 py-8 text-center text-amber-900/50">
                  불러오는 중...
                </td>
              </tr>
            ) : visibleLoans.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-5 py-8 text-center text-amber-900/50">
                  대출 기록이 없습니다.
                </td>
              </tr>
            ) : (
              visibleLoans.map((loan) => (
                <tr key={loan.id}>
                  <td className="px-5 py-3 text-amber-950">{loan.regNo}</td>
                  <td className="px-5 py-3 text-amber-950">{loan.title}</td>
                  <td className="px-5 py-3 text-amber-950">
                    {loan.borrowerId == null ? (
                      loan.borrowerName
                    ) : (
                      <button
                        type="button"
                        className="font-medium text-red-900 underline decoration-red-900/35 underline-offset-4 hover:decoration-red-900"
                        title="대출 내역 및 회원정보 수정"
                        onClick={() => {
                          if (loan.borrowerId != null)
                            setViewingBorrower({
                              id: loan.borrowerId,
                              name: loan.borrowerName,
                            });
                        }}>
                        {loan.borrowerName}
                      </button>
                    )}
                  </td>
                  <td className="px-5 py-3 text-amber-800">
                    {loanDay(loan.loanedAt)}
                  </td>
                  <td className="px-5 py-3 text-amber-800">{loan.dueAt}</td>
                  <td className="px-5 py-3 text-amber-800">
                    {loan.returnedAt ? loanDay(loan.returnedAt) : '-'}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`rounded px-2 py-1 text-sm font-medium ${STATUS_STYLE[loan.computedStatus]}`}>
                      {loan.computedStatus}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <button
                      type="button"
                      aria-label="관리"
                      onClick={() => setManagingLoan(loan)}
                      className="text-petal-600 hover:text-amber-950">
                      <SquarePen className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {loansData && loansData.pages > 1 && (
        <nav
          aria-label="대출 기록 페이지"
          className="flex items-center justify-center gap-4 text-amber-950">
          <button
            type="button"
            disabled={loansData.page <= 1}
            onClick={() => setPage(loansData.page - 1)}
            className="rounded border border-amber-900/20 px-4 py-2 disabled:opacity-40">
            이전
          </button>
          <span>
            {loansData.page} / {loansData.pages}
          </span>
          <button
            type="button"
            disabled={loansData.page >= loansData.pages}
            onClick={() => setPage(loansData.page + 1)}
            className="rounded border border-amber-900/20 px-4 py-2 disabled:opacity-40">
            다음
          </button>
        </nav>
      )}
      {isBookModalOpen && (
        <Modal title="도서 등록" onClose={() => setIsBookModalOpen(false)}>
          {registerBookError && (
            <p className="mb-3 text-sm text-red-600">
              {registerBookError.message}
            </p>
          )}
          <ManualBookEntryForm
            categories={categories}
            initialRegNo={
              scanResult?.status === 'not_found' ? scanResult.regNo : ''
            }
            submitLabel={
              isRegisteringBook ? '등록 중...' : '등록하고 대출 진행'
            }
            onSubmit={(book) => registerBookAndContinue(book)}
          />
        </Modal>
      )}

      {viewingBorrower && (
        <BorrowerDialog
          borrower={viewingBorrower}
          onClose={() => setViewingBorrower(null)}
        />
      )}
      {managingLoan && (
        <Modal title="대출 관리" onClose={() => setManagingLoan(null)}>
          <LoanManageModal
            loan={managingLoan}
            onClose={() => setManagingLoan(null)}
            onChanged={() => void refetchLoans()}
          />
        </Modal>
      )}
    </div>
  );
}
