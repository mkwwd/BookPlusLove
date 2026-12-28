'use client';

import { useEffect, useRef, useState } from 'react';

import { Camera, Crop, ImagePlus, X } from 'lucide-react';

import PhotoCapture, { type CoverSource } from './PhotoCapture';

const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded border border-amber-900/30 bg-white px-3 py-2.5 text-base whitespace-nowrap text-amber-950 hover:bg-petal-50';

export default function CoverInput({
  editable = false,
  url,
  preview,
  onUrlChange,
  onApply,
}: {
  editable?: boolean;
  url: string;
  preview: string;
  onUrlChange: (url: string) => void;
  onApply: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState<CoverSource | null>(null);
  const [selection, setSelection] = useState(0);
  const src = preview || url.trim();

  useEffect(() => {
    if (source && !dialog.current?.open) dialog.current?.showModal();
  }, [source]);

  return (
    <div>
      <label
        className="mb-1.5 block text-base font-medium text-amber-950"
        htmlFor="cover-url">
        표지 이미지
      </label>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:gap-x-5">
        <div className="bg-petal-200 h-24 w-16 overflow-hidden rounded-sm sm:row-span-2 sm:h-48 sm:w-36">
          {src && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt="도서 표지 미리보기"
              className="h-full w-full object-contain"
            />
          )}
        </div>
        <input
          id="cover-url"
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="표지 이미지 URL"
          className="w-full rounded border border-amber-900/20 bg-white/50 px-4 py-2.5 text-base placeholder:text-amber-900/75 focus:ring-2 focus:ring-amber-900/30 focus:outline-none sm:self-end"
        />
        <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1 sm:self-start">
          <input
            hidden
            ref={input}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                setSelection((id) => id + 1);
                setSource(file);
              }
            }}
          />
          <button
            type="button"
            className={buttonClass}
            onClick={() => input.current?.click()}>
            <ImagePlus size={18} />
            {editable && src ? '표지 변경' : '파일 선택'}
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() => setSource('camera')}>
            <Camera size={18} />
            사진으로 촬영
          </button>
          {editable && src && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => setSource({ url: src })}>
              <Crop size={18} />
              현재 표지 편집
            </button>
          )}
        </div>
      </div>
      {source && (
        <dialog
          ref={dialog}
          aria-label="표지 편집"
          onCancel={() => setSource(null)}
          className="m-auto max-h-[94dvh] w-[min(26rem,94vw)] overflow-y-auto rounded-lg bg-white text-amber-950 shadow-lg backdrop:bg-black/55">
          <div className="flex items-center justify-between border-b border-amber-900/10 px-5 py-3">
            <h3 className="mr-auto font-serif text-xl">표지 편집</h3>
            {source !== 'camera' && (
              <button
                type="button"
                className="hover:bg-petal-50 mr-2 inline-flex items-center gap-1.5 rounded border border-amber-900/25 px-3 py-2 text-sm"
                onClick={() => input.current?.click()}>
                <ImagePlus size={16} />
                다시 고르기
              </button>
            )}
            <button
              type="button"
              aria-label="편집 닫기"
              onClick={() => setSource(null)}
              className="p-2 hover:text-red-800">
              <X size={20} />
            </button>
          </div>
          <PhotoCapture
            key={selection}
            source={source}
            onClose={() => setSource(null)}
            onCapture={(file) => {
              onApply(file);
              setSource(null);
            }}
          />
        </dialog>
      )}
    </div>
  );
}
