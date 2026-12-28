'use client';

import { Suspense, useEffect, useRef, useState } from 'react';

import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  ImagePlus,
  PencilLine,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import * as XLSX from 'xlsx';

import IsbnCompareModal, {
  fetchIsbnLookup,
  type IsbnLookupResponse,
  type LookupFieldKey,
} from '@/components/IsbnCompareModal';
import { useHorizontalWheel } from '@/hooks/useHorizontalWheel';
import { generateAuthorCode } from '@/lib/authorCode';
import { categoryGroupLabel } from '@/lib/bookCategory';
import { looksLikeIsbn } from '@/lib/isbn';
import {
  formatPublicationDate,
  normalizePublicationDate,
} from '@/lib/publicationDate';
import { isValidRegNo, normalizeRegNoInput } from '@/lib/regNo';
import { supabase } from '@/utils/supabase/client';

import ManualBookEntryForm, {
  type BookCategory,
  type ScannedBook,
} from './ManualBookEntryForm';

type Method = 'manual' | 'excel';

type RegistrationResult = {
  registered: number;
  failed: { title: string; regNo: string; error: string }[];
  coverWarnings: string[];
};

type RegistrationProgress = {
  total: number;
  processed: number;
  registered: number;
  failed: number;
  coversTotal: number;
  coversProcessed: number;
  coversFailed: number;
  phase: 'covers' | 'books';
};

function RegistrationProgressDialog({
  progress,
  isSubmitting,
  error,
  coverWarnings,
  onConfirm,
}: {
  progress: RegistrationProgress;
  isSubmitting: boolean;
  error?: string;
  coverWarnings: string[];
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (!isSubmitting) confirmRef.current?.focus();
  }, [isSubmitting]);

  const title = isSubmitting
    ? progress.phase === 'covers'
      ? '표지 업로드 중'
      : '도서 등록 중'
    : error
      ? '등록 중단'
      : '등록 처리 완료';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="registration-progress-title"
      onCancel={(event) => event.preventDefault()}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-lg border border-amber-900/20 bg-white p-0 text-amber-950 shadow-lg backdrop:bg-black/40">
      <div className="border-b border-amber-900/10 px-6 py-4 sm:px-8">
        <h3
          id="registration-progress-title"
          className="font-serif text-2xl"
          role="status">
          {title}
        </h3>
      </div>
      <div className="space-y-5 p-6 text-base sm:p-8">
        <div className="space-y-3">
          <p role="status" className="tabular-nums">
            {progress.processed.toLocaleString()} /{' '}
            {progress.total.toLocaleString()}권 처리 ·{' '}
            {Math.floor((progress.processed / progress.total) * 100)}%
          </p>
          <progress
            aria-label="도서 등록 진행률"
            value={progress.processed}
            max={progress.total}
            className="block h-3 w-full overflow-hidden rounded-full accent-red-900 [&::-moz-progress-bar]:bg-red-900 [&::-webkit-progress-bar]:bg-red-100 [&::-webkit-progress-value]:bg-red-900"
          />
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 tabular-nums">
          <p>등록 성공 {progress.registered.toLocaleString()}권</p>
          <p>등록 실패 {progress.failed.toLocaleString()}권</p>
          {progress.coversTotal > 0 && (
            <p>
              표지 {progress.coversProcessed.toLocaleString()} /{' '}
              {progress.coversTotal.toLocaleString()}장 처리
              {progress.coversFailed > 0 &&
                ` (실패 ${progress.coversFailed.toLocaleString()}장)`}
            </p>
          )}
        </div>
        {!isSubmitting && (
          <>
            {error && (
              <p
                role="alert"
                className="wrap-anywhere whitespace-pre-line text-red-700">
                {error}
              </p>
            )}
            {progress.failed > 0 && <p>실패한 도서는 목록에 남아 있습니다.</p>}
            {!error && coverWarnings.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm wrap-anywhere text-amber-800">
                {coverWarnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            )}
            <div className="flex justify-end">
              <button
                ref={confirmRef}
                type="button"
                onClick={onConfirm}
                className="min-h-11 w-full rounded bg-red-900 px-8 py-3 text-base font-medium text-white transition hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 sm:w-auto">
                확인
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

const LOOKUP_FIELDS: LookupFieldKey[] = [
  'title',
  'author',
  'publisher',
  'page',
  'price',
  'pubDate',
  'volume',
  'coverUrl',
  'description',
];

function excelCell(row: string[], index: number): string {
  return (row[index] ?? '').trim();
}

function normalizeExcelRegNo(raw: string): string {
  const match = raw.match(/(\d+)/);
  if (!match) return '';
  return `MB${match[1].slice(-6).padStart(6, '0')}`;
}

function normalizeExcelPrice(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  return digits;
}

function readExcelRows(buffer: ArrayBuffer): string[][] {
  const workbook = XLSX.read(buffer, { type: 'array', cellNF: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.['!ref']) return [];
  const range = XLSX.utils.decode_range(sheet['!ref']);
  // Decode actual date cells using the workbook epoch, never a guessed century.
  for (let row = range.s.r; row <= range.e.r; row++) {
    const cell = sheet[XLSX.utils.encode_cell({ r: row, c: 8 })];
    if (cell?.t !== 'n' || !cell.z || !XLSX.SSF.is_date(String(cell.z)))
      continue;
    const format = String(cell.z).replace(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]/g, '');
    const invalidDate = `날짜 확인 필요 (Excel 값: ${cell.v})`;
    if (format.includes(';') || !/[yd]/i.test(format)) {
      cell.w = invalidDate;
      continue;
    }
    const date = XLSX.SSF.parse_date_code(cell.v, {
      date1904: !!workbook.Workbook?.WBProps?.date1904,
    });
    cell.w =
      (date &&
        normalizePublicationDate(
          `${String(date.y).padStart(4, '0')}-${date.m}-${date.d}`,
        )) ||
      invalidDate;
  }
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const first = rows.findIndex((row) => row.some((cell) => cell.trim()));
  const header = rows[first];
  if (header?.[0]?.trim() === '등록번호' && header[1]?.trim() === '제목') {
    const donorHeader = header[12]?.trim();
    if (
      header[11]?.trim() !== '쪽수' ||
      (donorHeader && donorHeader !== '기증자명')
    ) {
      throw new Error('Unexpected book import columns');
    }
    return rows
      .slice(first + 1)
      .map((row) => Array.from({ length: 15 }, (_, index) => row[index] ?? ''));
  }
  return rows;
}

function rowToScannedBook(
  row: string[],
  categories: BookCategory[],
): ScannedBook {
  const author = excelCell(row, 6);
  const title = excelCell(row, 1);
  const rawCategoryCode = excelCell(row, 2);
  const paddedCategoryCode = /^\d+$/.test(rawCategoryCode)
    ? rawCategoryCode.padStart(3, '0')
    : rawCategoryCode;
  const matchedCategory = categories.find((c) => c.code === paddedCategoryCode);
  // Legacy files put the donor in L; the 15-column format puts page count there.
  const hasPageColumn = row.length >= 14;
  const coverUrl = hasPageColumn ? excelCell(row, 14) : '';

  return {
    id: crypto.randomUUID(),
    isbn: excelCell(row, 10),
    title,
    author,
    publisher: excelCell(row, 7),
    price: normalizeExcelPrice(excelCell(row, 9)) || undefined,
    pubDate: formatPublicationDate(excelCell(row, 8)) || undefined,
    volume: excelCell(row, 4) || undefined,
    seriesTitle: excelCell(row, 5) || undefined,
    category: matchedCategory?.code ?? '',
    categoryMain: matchedCategory?.main_code ?? '',
    authorCode: excelCell(row, 3) || generateAuthorCode(author, title) || '',
    page: hasPageColumn ? excelCell(row, 11) || undefined : undefined,
    donorName: excelCell(row, hasPageColumn ? 12 : 11),
    description: excelCell(row, hasPageColumn ? 13 : 12) || undefined,
    coverUrl:
      /^https?:\/\//i.test(coverUrl) && URL.canParse(coverUrl)
        ? coverUrl
        : undefined,
    regNo: normalizeExcelRegNo(excelCell(row, 0)),
  };
}

function ScannedBookTable({
  books,
  registrationErrors,
  categories,
  onRemove,
  onUpdate,
  emptyText,
}: {
  books: ScannedBook[];
  registrationErrors?: ReadonlyMap<string, string>;
  categories: BookCategory[];
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: Partial<ScannedBook>) => void;
  emptyText: string;
}) {
  const mainOptions = Array.from(
    new Map(categories.map((c) => [c.main_code, c.main_label])).entries(),
  );

  const scrollRef = useHorizontalWheel();

  const [lookupBookId, setLookupBookId] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<IsbnLookupResponse | null>(
    null,
  );
  const [lookupErrors, setLookupErrors] = useState<Record<string, string>>({});
  const [coverErrors, setCoverErrors] = useState<Record<string, string>>({});

  const selectCover = (bookId: string, file: File) => {
    const error = !file.type.startsWith('image/')
      ? '이미지 파일만 선택할 수 있습니다.'
      : file.size > 5 * 1024 * 1024
        ? '파일 크기는 5MB 이하여야 합니다.'
        : '';
    setCoverErrors((prev) => ({ ...prev, [bookId]: error }));
    if (error) return;
    onUpdate(bookId, {
      coverUrl: URL.createObjectURL(file),
      coverFile: file,
    });
  };

  const {
    mutate: lookupIsbn,
    isPending: isLookingUp,
    variables: lookupVariables,
    reset: resetLookup,
  } = useMutation({
    mutationFn: (vars: { isbn: string; bookId: string }) =>
      fetchIsbnLookup(vars.isbn),
  });

  const handleLookup = (book: ScannedBook) => {
    const trimmed = book.isbn.trim();
    if (!trimmed || isLookingUp) return;
    if (!looksLikeIsbn(trimmed)) {
      setLookupErrors((prev) => ({
        ...prev,
        [book.id]: `"${trimmed}"은(는) ISBN 형식이 아닙니다.`,
      }));
      return;
    }
    setLookupErrors((prev) => {
      const next = { ...prev };
      delete next[book.id];
      return next;
    });
    setLookupBookId(book.id);
    lookupIsbn(
      { isbn: trimmed, bookId: book.id },
      {
        onSuccess: (result) => setLookupResult(result),
        onError: (err: Error, vars) => {
          setLookupErrors((prev) => ({ ...prev, [vars.bookId]: err.message }));
        },
      },
    );
  };

  return (
    <div className="mt-4">
      {books.length > 0 && (
        <p className="mb-1.5 text-sm text-amber-800">
          → 표를 옆으로 스크롤하면 삭제 버튼 등 나머지 항목을 볼 수 있어요.
          <br />→ 세로 스크롤바 위에서 휠을 돌리면 아래로 스크롤돼요.
        </p>
      )}
      <div
        ref={scrollRef}
        className="scrollbar-visible @container max-h-[70vh] max-w-full overflow-auto rounded-lg border border-amber-900/20 bg-white/40 shadow-sm backdrop-blur-sm">
        <table className="w-full min-w-max text-left text-base whitespace-nowrap">
          <thead className="border-b border-amber-900/20 text-amber-800">
            <tr>
              <th className="px-5 py-3 font-medium">표지</th>
              <th className="px-5 py-3 font-medium">제목</th>
              <th className="px-5 py-3 font-medium">저자</th>
              <th className="px-5 py-3 font-medium">출판사</th>
              <th className="px-5 py-3 font-medium">출판일</th>
              <th className="px-5 py-3 font-medium">ISBN</th>
              <th className="px-5 py-3 font-medium">쪽수</th>
              <th className="px-5 py-3 font-medium">정가</th>
              <th className="px-5 py-3 font-medium">등록번호</th>
              <th className="px-5 py-3 font-medium">분류코드</th>
              <th className="px-5 py-3 font-medium">저자기호</th>
              <th className="px-5 py-3 font-medium">권차</th>
              <th className="px-5 py-3 font-medium">시리즈명</th>
              <th className="px-5 py-3 font-medium">기증자명</th>
              <th className="px-5 py-3 font-medium">줄거리</th>
              <th className="px-5 py-3 font-medium">삭제</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-900/10">
            {books.length === 0 ? (
              <tr>
                <td
                  colSpan={16}
                  className="px-5 py-8 text-center text-amber-900/50">
                  {emptyText}
                </td>
              </tr>
            ) : (
              books.map((book) => {
                const failure = registrationErrors?.get(book.id);
                const trimmedRegNo = book.regNo.trim();
                const isRegNoInvalid =
                  trimmedRegNo === '' || !isValidRegNo(trimmedRegNo);
                const isRegNoDuplicate =
                  trimmedRegNo !== '' &&
                  books.filter((b) => b.regNo.trim() === trimmedRegNo).length >
                    1;

                return [
                  <tr key={book.id}>
                    <td className="px-5 py-3">
                      <div className="flex w-44 items-start gap-3">
                        <div className="h-14 w-10 shrink-0">
                          {book.coverUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={book.coverUrl}
                              alt=""
                              className="h-14 w-10 rounded-sm object-cover"
                            />
                          ) : (
                            <div className="bg-petal-200 h-14 w-10 rounded-sm" />
                          )}
                        </div>
                        <div className="flex flex-col items-start gap-2">
                          <label className="hover:bg-petal-50 flex cursor-pointer items-center gap-1.5 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm text-amber-950 focus-within:ring-2 focus-within:ring-amber-900/30">
                            <ImagePlus className="h-4 w-4" aria-hidden="true" />
                            표지 선택
                            <input
                              type="file"
                              accept="image/*"
                              aria-label={`${book.title || '도서'} 표지 선택`}
                              className="sr-only"
                              onChange={(event) => {
                                const file = event.currentTarget.files?.[0];
                                event.currentTarget.value = '';
                                if (file) selectCover(book.id, file);
                              }}
                            />
                          </label>
                          {book.coverUrl && (
                            <button
                              type="button"
                              title="표지 제거"
                              aria-label={`${book.title || '도서'} 표지 제거`}
                              onClick={() => {
                                setCoverErrors((prev) => ({
                                  ...prev,
                                  [book.id]: '',
                                }));
                                onUpdate(book.id, { coverUrl: '' });
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded text-amber-800 hover:bg-red-50 hover:text-red-800">
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                      {coverErrors[book.id] && (
                        <p
                          role="alert"
                          className="mt-2 w-44 text-sm whitespace-normal text-red-600">
                          {coverErrors[book.id]}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.title}
                        onChange={(e) =>
                          onUpdate(book.id, { title: e.target.value })
                        }
                        placeholder="제목 입력 필요"
                        className={`w-40 rounded border bg-white/50 px-2 py-1.5 text-sm placeholder:text-red-400 focus:ring-2 focus:outline-none ${
                          book.title.trim() === ''
                            ? 'border-red-400 focus:ring-red-300'
                            : 'border-amber-900/20 focus:ring-amber-900/30'
                        }`}
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.author}
                        onChange={(e) =>
                          onUpdate(book.id, { author: e.target.value })
                        }
                        className="w-32 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.publisher}
                        onChange={(e) =>
                          onUpdate(book.id, { publisher: e.target.value })
                        }
                        className="w-32 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.pubDate ?? ''}
                        onChange={(e) =>
                          onUpdate(book.id, { pubDate: e.target.value })
                        }
                        onBlur={() =>
                          onUpdate(book.id, {
                            pubDate: formatPublicationDate(book.pubDate),
                          })
                        }
                        placeholder="예: 2017-03-31"
                        className="w-32 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={book.isbn}
                          onChange={(e) => {
                            onUpdate(book.id, { isbn: e.target.value });
                            setLookupErrors((prev) => {
                              if (!(book.id in prev)) return prev;
                              const next = { ...prev };
                              delete next[book.id];
                              return next;
                            });
                          }}
                          placeholder="ISBN"
                          className="w-28 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 font-mono text-sm placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={
                            isLookingUp && lookupVariables?.bookId === book.id
                          }
                          onClick={() => handleLookup(book)}
                          className="hover:bg-petal-50 shrink-0 rounded border border-amber-900/30 bg-white/50 px-2 py-1.5 text-xs whitespace-nowrap text-amber-950 transition disabled:opacity-50">
                          {isLookingUp && lookupVariables?.bookId === book.id
                            ? '조회중'
                            : '조회'}
                        </button>
                        {isLookingUp && lookupVariables?.bookId === book.id && (
                          <button
                            type="button"
                            onClick={() => {
                              resetLookup();
                              setLookupBookId(null);
                              setLookupResult(null);
                            }}
                            className="hover:bg-petal-50 shrink-0 rounded border border-amber-900/30 bg-white/50 px-2 py-1.5 text-xs whitespace-nowrap text-amber-950 transition">
                            조회 취소
                          </button>
                        )}
                      </div>
                      {lookupErrors[book.id] && (
                        <p className="mt-1 text-xs text-red-600">
                          {lookupErrors[book.id]}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.page ?? ''}
                        onChange={(e) =>
                          onUpdate(book.id, { page: e.target.value })
                        }
                        className="w-16 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.price ?? ''}
                        onChange={(e) =>
                          onUpdate(book.id, { price: e.target.value })
                        }
                        className="w-20 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.regNo}
                        onChange={(e) => {
                          // 한글 조합(IME) 도중에는 값을 건드리지 않는다 —
                          // 조합 중에 값을 바꾸면 조합 중이던 문자가
                          // 중복 커밋되는 문제가 있다. 조합이 끝난 뒤
                          // onCompositionEnd에서만 보정한다.
                          if ((e.nativeEvent as InputEvent).isComposing) {
                            onUpdate(book.id, { regNo: e.target.value });
                            return;
                          }
                          onUpdate(book.id, {
                            regNo: normalizeRegNoInput(e.target.value),
                          });
                        }}
                        onCompositionEnd={(e) =>
                          onUpdate(book.id, {
                            regNo: normalizeRegNoInput(e.currentTarget.value),
                          })
                        }
                        placeholder="예: MB123456"
                        className={`w-32 rounded border bg-white/50 px-2 py-1.5 text-sm placeholder:text-amber-900/40 focus:ring-2 focus:outline-none ${
                          isRegNoInvalid || isRegNoDuplicate
                            ? 'border-red-400 focus:ring-red-300'
                            : 'border-amber-900/20 focus:ring-amber-900/30'
                        }`}
                      />
                      {isRegNoDuplicate ? (
                        <p className="mt-1 text-xs text-red-600">중복된 번호</p>
                      ) : (
                        isRegNoInvalid && (
                          <p className="mt-1 text-xs text-red-600">
                            필수, MB+숫자 6자리
                          </p>
                        )
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex gap-1">
                        <select
                          value={book.categoryMain}
                          onChange={(e) =>
                            onUpdate(book.id, {
                              categoryMain: e.target.value,
                              category: '',
                            })
                          }
                          className="rounded border border-amber-900/20 bg-white/50 px-1.5 py-1.5 text-sm text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
                          <option value="">대분류</option>
                          {mainOptions.map(([code, label]) => (
                            <option key={code} value={code}>
                              {code} {label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={book.category}
                          disabled={!book.categoryMain}
                          onChange={(e) =>
                            onUpdate(book.id, { category: e.target.value })
                          }
                          className="rounded border border-amber-900/20 bg-white/50 px-1.5 py-1.5 text-sm text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none disabled:opacity-50">
                          <option value="">세부분류</option>
                          {categories
                            .filter((c) => c.main_code === book.categoryMain)
                            .map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code} {c.label}
                              </option>
                            ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.authorCode}
                        onChange={(e) =>
                          onUpdate(book.id, { authorCode: e.target.value })
                        }
                        placeholder="예: 게68ㄴ"
                        className="w-20 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.volume ?? ''}
                        onChange={(e) =>
                          onUpdate(book.id, { volume: e.target.value })
                        }
                        placeholder="선택"
                        className="w-16 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.seriesTitle ?? ''}
                        onChange={(e) =>
                          onUpdate(book.id, { seriesTitle: e.target.value })
                        }
                        placeholder="선택"
                        className="w-28 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={book.donorName}
                        onChange={(e) =>
                          onUpdate(book.id, {
                            donorName: e.target.value,
                            donorUserId: null,
                          })
                        }
                        placeholder="선택"
                        className="w-20 rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <textarea
                        aria-label={`${book.title || '도서'} 줄거리`}
                        rows={3}
                        value={book.description ?? ''}
                        onChange={(e) =>
                          onUpdate(book.id, { description: e.target.value })
                        }
                        className="block w-72 resize-y rounded border border-amber-900/20 bg-white/50 px-2 py-1.5 text-sm leading-relaxed whitespace-pre-wrap focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        aria-label="목록에서 삭제"
                        onClick={() => onRemove(book.id)}
                        className="text-petal-600 hover:text-red-800">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>,
                  failure && (
                    <tr key={book.id + '-error'} className="bg-red-50">
                      <td colSpan={16} className="p-0">
                        <p className="sticky left-0 w-[100cqw] px-5 py-3 text-sm break-words whitespace-pre-wrap text-red-800">
                          <strong>등록 실패 ({book.regNo})</strong>: {failure}
                        </p>
                      </td>
                    </tr>
                  ),
                ];
              })
            )}
          </tbody>
        </table>
      </div>
      {lookupResult && lookupBookId && (
        <IsbnCompareModal
          result={lookupResult}
          fields={LOOKUP_FIELDS}
          currentValues={(() => {
            const current = books.find((b) => b.id === lookupBookId);
            if (!current) return undefined;
            return {
              title: current.title,
              author: current.author,
              publisher: current.publisher,
              page: current.page,
              price: current.price,
              pubDate: current.pubDate,
              volume: current.volume,
              coverUrl: current.coverUrl,
              description: current.description,
            };
          })()}
          onApply={(values) => {
            if (values.coverUrl !== undefined) {
              setCoverErrors((prev) => ({ ...prev, [lookupBookId]: '' }));
            }
            onUpdate(lookupBookId, {
              ...values,
              ...(values.pubDate !== undefined
                ? { pubDate: formatPublicationDate(values.pubDate) }
                : {}),
            });
            setLookupResult(null);
            setLookupBookId(null);
          }}
          onClose={() => {
            setLookupResult(null);
            setLookupBookId(null);
          }}
        />
      )}
    </div>
  );
}

function BookRegisterContent() {
  const searchParams = useSearchParams();
  const initialMethod: Method =
    searchParams.get('method') === 'excel' ? 'excel' : 'manual';
  const [method, setMethod] = useState<Method>(initialMethod);
  const [justSubmitted, setJustSubmitted] = useState(false);

  // 방법(직접입력/엑셀)과 무관하게 등록 대상 목록은 하나로 공유한다.
  const [entries, setEntries] = useState<ScannedBook[]>([]);

  const [fileName, setFileName] = useState<string | null>(null);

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

  const switchMethod = (next: Method) => {
    setMethod(next);
  };

  const [registrationErrors, setRegistrationErrors] = useState(
    new Map<string, string>(),
  );

  const updateEntry = (id: string, patch: Partial<ScannedBook>) => {
    if (registrationErrors.has(id)) {
      setRegistrationErrors((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    }
    if (patch.coverUrl !== undefined) {
      const previousUrl = entries.find((book) => book.id === id)?.coverUrl;
      if (previousUrl?.startsWith('blob:') && previousUrl !== patch.coverUrl) {
        URL.revokeObjectURL(previousUrl);
      }
      // API cover selection must also clear any previously selected local file.
      patch = { ...patch, coverFile: patch.coverFile };
    }
    setEntries((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    );
  };

  const [excelParseError, setExcelParseError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setExcelParseError(null);

    try {
      const buffer = await file.arrayBuffer();
      const rows = readExcelRows(buffer);

      const parsedBooks = rows
        .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
        .map((row) => rowToScannedBook(row, categories));

      setEntries((prev) => [...prev, ...parsedBooks]);
    } catch {
      setExcelParseError(
        '엑셀 파일을 읽는 데 실패했습니다. 파일 형식을 확인해주세요.',
      );
    }
    setJustSubmitted(false);
    e.target.value = '';
  };

  const [submitResult, setSubmitResult] = useState<RegistrationResult | null>(
    null,
  );
  const [progress, setProgress] = useState<RegistrationProgress | null>(null);

  const {
    mutate: submitEntries,
    isPending: isSubmitting,
    error: submitError,
    reset: resetSubmission,
  } = useMutation({
    retry: false,
    mutationFn: async (books: ScannedBook[]) => {
      const result: RegistrationResult = {
        registered: 0,
        failed: [],
        coverWarnings: [],
      };
      const current: RegistrationProgress = {
        total: books.length,
        processed: 0,
        registered: 0,
        failed: 0,
        coversTotal: books.filter((book) => book.coverFile).length,
        coversProcessed: 0,
        coversFailed: 0,
        phase: 'books',
      };
      setProgress({ ...current });

      for (let offset = 0; offset < books.length; offset += 20) {
        const batch = books.slice(offset, offset + 20);
        const prepared: ScannedBook[] = [];

        // Upload only this batch's files so an interruption leaves later covers untouched.
        for (const book of batch) {
          if (!book.coverFile) {
            prepared.push(book);
            continue;
          }
          current.phase = 'covers';
          setProgress({ ...current });
          try {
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
            prepared.push({
              ...book,
              coverUrl: coverBody.url,
              coverFile: undefined,
            });
          } catch {
            current.coversFailed++;
            result.coverWarnings.push(
              `"${book.title}" 표지 업로드에 실패해 표지 없이 등록을 시도합니다.`,
            );
            prepared.push({
              ...book,
              coverUrl: undefined,
              coverFile: undefined,
            });
          }
          current.coversProcessed++;
          setProgress({ ...current });
        }

        current.phase = 'books';
        setProgress({ ...current });
        let body: RegistrationResult;
        try {
          const res = await fetch('/api/admin/books', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ books: prepared }),
          });
          const data = await res.json();
          result.coverWarnings.push(...(data.coverWarnings ?? []));
          if (!res.ok) {
            throw new Error(data.error ?? '등록에 실패했습니다.');
          }
          if (
            !Number.isInteger(data.registered) ||
            data.registered < 0 ||
            !Array.isArray(data.failed) ||
            data.registered + data.failed.length !== batch.length
          ) {
            throw new Error('등록 결과를 확인하지 못했습니다.');
          }
          body = data;
        } catch (error) {
          setSubmitResult({
            ...result,
            failed: [...result.failed],
            coverWarnings: [...result.coverWarnings],
          });
          throw new Error(
            [
              error instanceof Error
                ? error.message
                : '등록 요청이 중단되었습니다.',
              ...result.coverWarnings,
              `${offset + 1}~${offset + batch.length}번째 도서는 저장 여부를 확인하지 못했습니다. 도서 목록에서 등록번호를 확인한 뒤 다시 시도해주세요. 이후 항목은 전송하지 않았습니다.`,
            ].join('\n'),
            { cause: error },
          );
        }

        const failures = new Map(
          body.failed.map((item) => [item.regNo.trim(), item.error]),
        );
        const batchErrors = new Map<string, string>();
        const savedIds = new Set<string>();
        for (const book of batch) {
          const reason = failures.get(book.regNo.trim());
          if (failures.has(book.regNo.trim())) {
            batchErrors.set(book.id, reason || '도서 정보를 확인해주세요.');
            continue;
          }
          savedIds.add(book.id);
          if (book.coverUrl?.startsWith('blob:'))
            URL.revokeObjectURL(book.coverUrl);
        }
        // Commit confirmed batches immediately; retain original failed/unsent drafts for retry.
        if (batchErrors.size) {
          setRegistrationErrors((prev) => new Map([...prev, ...batchErrors]));
        }
        setEntries((prev) => prev.filter((book) => !savedIds.has(book.id)));
        result.registered += body.registered;
        result.failed.push(...body.failed);
        current.processed += batch.length;
        current.registered = result.registered;
        current.failed = result.failed.length;
        setProgress({ ...current });
        setSubmitResult({
          ...result,
          failed: [...result.failed],
          coverWarnings: [...result.coverWarnings],
        });
      }
      return result;
    },
    onSuccess: ({ failed }) => {
      if (failed.length === 0) setFileName(null);
      setJustSubmitted(true);
    },
    onError: () => setJustSubmitted(true),
  });

  const handleSubmit = () => {
    setRegistrationErrors(new Map());
    setJustSubmitted(false);
    setSubmitResult(null);
    submitEntries(entries);
  };

  const handleReset = () => {
    if (isSubmitting || entries.length === 0) return;
    if (
      !window.confirm(
        `등록 대기 중인 ${entries.length}권을 목록에서 비울까요? DB에 등록된 도서는 삭제되지 않습니다.`,
      )
    )
      return;
    for (const book of entries) {
      if (book.coverUrl?.startsWith('blob:'))
        URL.revokeObjectURL(book.coverUrl);
    }
    setEntries([]);
    setRegistrationErrors(new Map());
    setFileName(null);
    setExcelParseError(null);
    setJustSubmitted(false);
    setSubmitResult(null);
    setProgress(null);
    resetSubmission();
  };

  const hasInvalidRegNo = entries.some((book) => {
    const trimmed = book.regNo.trim();
    if (!trimmed) return true;
    const isDuplicate =
      entries.filter((b) => b.regNo.trim() === trimmed).length > 1;
    return !isValidRegNo(trimmed) || isDuplicate;
  });

  const hasEmptyTitle = entries.some((book) => book.title.trim() === '');

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/admin/books"
          aria-label="목록으로"
          className="text-amber-800 hover:text-amber-950">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h2 className="font-serif text-3xl text-amber-950">도서 등록</h2>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-amber-900/20">
        <button
          type="button"
          onClick={() => switchMethod('manual')}
          className={`flex items-center gap-1.5 border-b-2 px-4 py-3 text-base transition ${
            method === 'manual'
              ? 'border-red-900 text-red-900'
              : 'border-transparent text-amber-800 hover:text-amber-950'
          }`}>
          <PencilLine className="h-4 w-4" />
          도서 등록
        </button>
        <button
          type="button"
          onClick={() => switchMethod('excel')}
          className={`flex items-center gap-1.5 border-b-2 px-4 py-3 text-base transition ${
            method === 'excel'
              ? 'border-red-900 text-red-900'
              : 'border-transparent text-amber-800 hover:text-amber-950'
          }`}>
          <FileSpreadsheet className="h-4 w-4" />
          엑셀 업로드
        </button>
      </div>

      {justSubmitted && submitResult && (
        <div className="space-y-2">
          {submitResult.registered > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-5 py-3 text-base text-green-800">
              <CheckCircle2 className="h-5 w-5" />
              {submitResult.registered}권이 등록되었습니다.
            </div>
          )}
          {submitResult.coverWarnings.length > 0 && (
            <div className="border-petal-400 border-l-petal-600 bg-petal-200 text-petal-800 rounded-lg border border-l-4 px-5 py-3 text-base">
              {submitResult.coverWarnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}
        </div>
      )}
      {submitError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-5 py-3 text-base whitespace-pre-line text-red-700">
          {submitError.message}
        </div>
      )}

      <fieldset disabled={isSubmitting} className="contents">
        {method === 'manual' && (
          <ManualBookEntryForm
            categories={categories}
            existingRegNos={entries.map((e) => e.regNo)}
            onSubmit={(book) => setEntries((prev) => [...prev, book])}
            onReset={() => setJustSubmitted(false)}
          />
        )}

        {method === 'excel' && (
          <div className="rounded-lg border border-amber-900/20 bg-white/40 p-6 shadow-sm backdrop-blur-sm">
            <label className="mb-2 block text-base font-medium text-amber-950">
              엑셀 파일
            </label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="file:bg-petal-200 file:text-petal-900 hover:file:bg-petal-300 block w-full text-base text-amber-950 file:mr-4 file:rounded file:border-0 file:px-4 file:py-2.5 file:text-base file:font-medium"
            />
            <p className="mt-2 text-sm text-amber-800">
              열 순서: 등록번호, 제목, 분류코드, 저자기호, 권차, 시리즈명, 저자,
              출판사, 출판일, 정가, ISBN, 쪽수, 기증자명, 줄거리, 표지 URL
            </p>
            <p className="mt-2 text-sm text-amber-800">
              기존 13열 파일도 올릴 수 있습니다. 새 파일에서 줄거리와 표지 URL을
              모두 비우면 첫 행에 열 이름(12번째: 쪽수)을 넣어주세요.
            </p>
            {fileName && (
              <p className="mt-2 text-sm text-amber-950">
                선택된 파일: {fileName}
              </p>
            )}
            {excelParseError && (
              <p className="mt-2 text-sm text-red-600">{excelParseError}</p>
            )}
            <p className="mt-2 text-sm text-amber-800">
              제목이 비어있거나 분류코드가 일치하지 않는 항목은 아래 표에서
              빨간색으로 표시되니, 표에서 직접 입력해 채워주세요.
            </p>
          </div>
        )}

        <ScannedBookTable
          books={entries}
          registrationErrors={registrationErrors}
          categories={categories}
          onRemove={(id) =>
            setEntries((prev) => {
              const removed = prev.find((b) => b.id === id);
              if (removed?.coverUrl?.startsWith('blob:')) {
                URL.revokeObjectURL(removed.coverUrl);
              }
              return prev.filter((b) => b.id !== id);
            })
          }
          onUpdate={updateEntry}
          emptyText="등록할 도서가 없습니다. 위에서 조회/직접 입력 또는 엑셀 업로드로 추가해주세요."
        />

        {hasInvalidRegNo && (
          <p className="text-sm text-red-600">
            등록번호 형식이 잘못되었거나 중복된 항목이 있습니다. 표에서
            빨간색으로 표시된 등록번호를 확인해주세요.
          </p>
        )}
        {hasEmptyTitle && (
          <p className="text-sm text-red-600">
            제목이 비어있는 항목이 있습니다. 표에서 빨간색으로 표시된 제목 칸을
            채워주세요.
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3 pt-4">
          <button
            type="button"
            aria-label="목록 초기화"
            disabled={entries.length === 0 || isSubmitting}
            onClick={handleReset}
            className="hover:bg-petal-50 inline-flex items-center justify-center gap-2 rounded border border-amber-900/20 bg-white/50 px-4 py-3 text-lg font-medium text-amber-950 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900 disabled:opacity-50 sm:px-6">
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            초기화
          </button>
          <button
            type="button"
            disabled={
              entries.length === 0 ||
              hasInvalidRegNo ||
              hasEmptyTitle ||
              isSubmitting
            }
            onClick={handleSubmit}
            className="rounded bg-red-900 px-4 py-3 text-lg font-medium text-white transition hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 disabled:opacity-50 sm:px-8">
            {isSubmitting
              ? '등록 중...'
              : entries.length > 0
                ? `${entries.length}권 등록하기`
                : '등록하기'}
          </button>
        </div>
      </fieldset>
      {progress && (
        <RegistrationProgressDialog
          progress={progress}
          isSubmitting={isSubmitting}
          error={submitError?.message}
          coverWarnings={submitResult?.coverWarnings ?? []}
          onConfirm={() => setProgress(null)}
        />
      )}
    </div>
  );
}

export default function AdminBookRegisterPage() {
  return (
    <Suspense fallback={null}>
      <BookRegisterContent />
    </Suspense>
  );
}
