'use client';

import { useEffect, useRef, useState } from 'react';

import { Crop, Eye, RotateCcw, RotateCw, Scan } from 'lucide-react';

import { BookShape } from './BookCard';

const coverWidth = 600;
const coverHeight = 720;
const fullFrame = { left: 0, top: 0, right: 1, bottom: 1 };
const corners = [
  ['left', 'top', '왼쪽 위'],
  ['right', 'top', '오른쪽 위'],
  ['left', 'bottom', '왼쪽 아래'],
  ['right', 'bottom', '오른쪽 아래'],
] as const;
type Corner = (typeof corners)[number];

function resize(
  frame: typeof fullFrame,
  [x, y]: Corner,
  dx: number,
  dy: number,
) {
  return {
    ...frame,
    [x]:
      x === 'left'
        ? Math.max(0, Math.min(frame.right - 0.16, frame.left + dx))
        : Math.min(1, Math.max(frame.left + 0.16, frame.right + dx)),
    [y]:
      y === 'top'
        ? Math.max(0, Math.min(frame.bottom - 0.16, frame.top + dy))
        : Math.min(1, Math.max(frame.top + 0.16, frame.bottom + dy)),
  };
}
const primary =
  'rounded bg-red-900 px-5 py-2.5 text-white hover:bg-red-800 disabled:opacity-50';
const secondary =
  'rounded border border-amber-900/25 px-4 py-2.5 hover:bg-petal-50';

type Picture = HTMLImageElement | HTMLCanvasElement;
export type CoverSource = File | 'camera' | { url: string };
type Point = { x: number; y: number };
type Actions = {
  onCapture: (file: File) => void;
  onClose: () => void;
};

export default function PhotoCapture({
  source,
  ...actions
}: Actions & { source: CoverSource }) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (source === 'camera') return;
    const image = new Image();
    const local = source instanceof File;
    const url = local ? URL.createObjectURL(source) : source.url;
    // A remote image needs CORS permission before it can be exported from canvas.
    if (!local) image.crossOrigin = 'anonymous';
    image.onload = () => setPicture(image);
    image.onerror = () => setFailed(true);
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
      if (local) URL.revokeObjectURL(url);
    };
  }, [source]);

  if (picture)
    return (
      <CropStage
        image={picture}
        onRetake={source === 'camera' ? () => setPicture(null) : undefined}
        {...actions}
      />
    );
  if (source === 'camera') return <Camera onShoot={setPicture} />;
  return (
    <p role="status" className="p-5">
      {failed
        ? source instanceof File
          ? '이미지를 열 수 없습니다. 다른 파일을 선택해주세요.'
          : '현재 표지를 편집용으로 불러올 수 없습니다. 다시 고르기에서 이미지 파일을 선택해 주세요.'
        : '사진을 불러오는 중입니다.'}
    </p>
  );
}

function Camera({ onShoot }: { onShoot: (image: HTMLCanvasElement) => void }) {
  const supported = typeof navigator.mediaDevices?.getUserMedia === 'function';
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!supported) return;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('카메라를 시작할 수 없습니다. 카메라 권한을 확인해주세요.');
        }
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [supported]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    onShoot(canvas);
  };

  if (!supported || error)
    return (
      <p role="alert" className="p-5">
        {error ?? '카메라를 사용할 수 없습니다. 파일을 선택해주세요.'}
      </p>
    );
  return (
    <>
      <video
        ref={videoRef}
        muted
        playsInline
        className="h-[52dvh] w-full bg-black object-contain"
      />
      <div className="flex justify-center p-4">
        <button type="button" className={primary} onClick={handleCapture}>
          촬영
        </button>
      </div>
    </>
  );
}

function CropStage({
  image,
  onRetake,
  onClose,
  onCapture,
}: Actions & { image: Picture; onRetake?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<(Point & { corner?: Corner }) | null>(null);
  const result = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState(fullFrame);
  const [preview, setPreview] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const width = turn % 2 ? image.height : image.width;
  const height = turn % 2 ? image.width : image.height;
  const base = Math.min(coverWidth / width, coverHeight / height);
  const scale = base * zoom;

  // Allow free positioning, but keep at least half of the smaller span visible.
  const constrain = (x: number, y: number, z: number) => {
    const limitX = Math.max(1, (width * base * z) / coverWidth) / 2;
    const limitY = Math.max(1, (height * base * z) / coverHeight) / 2;
    return {
      x: Math.max(-limitX, Math.min(limitX, x)),
      y: Math.max(-limitY, Math.min(limitY, y)),
    };
  };

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, coverWidth, coverHeight);
    ctx.translate(coverWidth * (0.5 + pan.x), coverHeight * (0.5 + pan.y));
    ctx.rotate((turn * Math.PI) / 2);
    ctx.scale(scale, scale);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    ctx.restore();

    // Render the selection from the original, not the downscaled editor canvas.
    const out = result.current?.getContext('2d');
    if (!out) return;
    const { left, right, top, bottom } = frame;
    const factor = 1 / Math.max(right - left, bottom - top);
    out.save();
    out.fillStyle = 'white';
    out.fillRect(0, 0, coverWidth, coverHeight);
    out.translate(coverWidth / 2, coverHeight / 2);
    out.scale(factor, factor);
    const cw = (right - left) * coverWidth;
    const ch = (bottom - top) * coverHeight;
    out.beginPath();
    out.rect(-cw / 2, -ch / 2, cw, ch);
    out.clip();
    out.translate(
      coverWidth * (0.5 + pan.x - (left + right) / 2),
      coverHeight * (0.5 + pan.y - (top + bottom) / 2),
    );
    out.rotate((turn * Math.PI) / 2);
    out.scale(scale, scale);
    out.drawImage(image, -image.width / 2, -image.height / 2);
    out.restore();
  }, [image, pan, turn, scale, frame]);

  const resetFrame = () => {
    setFrame(fullFrame);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const rotate = (direction: number) => {
    setTurn((turn + direction + 4) % 4);
    resetFrame();
  };

  const confirm = () => {
    const el = result.current;
    if (!el || saving) return;
    setSaving(true);
    el.toBlob(
      (blob) => {
        if (result.current !== el) return;
        if (!blob) {
          setError(true);
          setSaving(false);
          return;
        }
        onCapture(
          new File([blob], `cover-${Date.now()}.jpg`, { type: 'image/jpeg' }),
        );
      },
      'image/jpeg',
      0.9,
    );
  };

  return (
    <>
      <div className="mx-4 my-3 flex rounded-md bg-amber-950/5 p-1">
        <button
          type="button"
          aria-pressed={!preview}
          className="flex flex-1 items-center justify-center gap-1 rounded py-2 text-sm aria-pressed:bg-white aria-pressed:font-medium aria-pressed:text-red-900 aria-pressed:shadow-sm"
          onClick={() => setPreview(null)}>
          <Crop size={16} />
          표지 편집하기
        </button>
        <button
          type="button"
          aria-pressed={!!preview}
          className="flex flex-1 items-center justify-center gap-1 rounded py-2 text-sm aria-pressed:bg-white aria-pressed:font-medium aria-pressed:text-red-900 aria-pressed:shadow-sm"
          onClick={() =>
            setPreview(result.current?.toDataURL('image/jpeg', 0.9) ?? null)
          }>
          <Eye size={16} />
          미리보기
        </button>
      </div>
      {preview && (
        <div className="flex justify-center bg-stone-100 p-5">
          <div className="w-[min(100%,35dvh)] [&>div]:max-w-none">
            <BookShape coverUrl={preview} title="저장할" />
          </div>
        </div>
      )}
      <div
        className={preview ? 'hidden' : 'flex justify-center bg-stone-900 p-5'}>
        <div
          className="relative w-[min(100%,35dvh)] cursor-grab touch-none outline-2 outline-white select-none active:cursor-grabbing"
          onPointerDown={(e) => {
            if (!e.isPrimary) return;
            const corner = corners.find(
              (c) => c[2] === (e.target as HTMLElement).dataset.corner,
            );
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, corner };
          }}
          onPointerMove={(e) => {
            if (
              !drag.current ||
              !e.currentTarget.hasPointerCapture(e.pointerId)
            )
              return;
            const bounds = e.currentTarget.getBoundingClientRect();
            const dx = (e.clientX - drag.current.x) / bounds.width;
            const dy = (e.clientY - drag.current.y) / bounds.height;
            const { corner } = drag.current;
            drag.current = { x: e.clientX, y: e.clientY, corner };
            if (corner) setFrame((prev) => resize(prev, corner, dx, dy));
            else setPan((prev) => constrain(prev.x + dx, prev.y + dy, zoom));
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}>
          <canvas
            ref={canvas}
            width={coverWidth}
            height={coverHeight}
            aria-label="표지 편집 영역"
            className="block h-auto w-full"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="absolute border-2 border-dashed border-white shadow-[0_0_0_100vmax_rgb(0_0_0/55%),inset_0_0_0_1px_rgb(0_0_0/40%)]"
              style={{
                left: frame.left * 100 + '%',
                top: frame.top * 100 + '%',
                right: (1 - frame.right) * 100 + '%',
                bottom: (1 - frame.bottom) * 100 + '%',
              }}
            />
          </div>
          {corners.map((corner) => {
            const [x, y, label] = corner;
            return (
              <button
                type="button"
                key={label}
                data-corner={label}
                aria-label={label + ' 자르기'}
                title={label + ' 자르기'}
                className="absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                style={{
                  left: frame[x] * 100 + '%',
                  top: frame[y] * 100 + '%',
                  cursor:
                    (x === 'left') === (y === 'top')
                      ? 'nwse-resize'
                      : 'nesw-resize',
                }}
                onKeyDown={(e) => {
                  const dx =
                    Number(e.key === 'ArrowRight') -
                    Number(e.key === 'ArrowLeft');
                  const dy =
                    Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
                  if (dx || dy) {
                    e.preventDefault();
                    setFrame((prev) =>
                      resize(prev, corner, dx / 100, dy / 100),
                    );
                  }
                }}>
                <span className="pointer-events-none size-4 rounded-full border-2 border-white bg-red-900 shadow-md" />
              </button>
            );
          })}
        </div>
      </div>
      <canvas ref={result} width={coverWidth} height={coverHeight} hidden />
      {preview ? (
        <div className="flex h-16 items-center justify-center text-sm text-amber-900 tabular-nums">
          {coverWidth} × {coverHeight} px
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2 px-4 py-3">
          <button
            type="button"
            title="왼쪽으로 90도 회전"
            aria-label="왼쪽으로 90도 회전"
            className="hover:bg-petal-50 rounded p-2.5"
            onClick={() => rotate(-1)}>
            <RotateCcw size={20} />
          </button>
          <button
            type="button"
            title="오른쪽으로 90도 회전"
            aria-label="오른쪽으로 90도 회전"
            className="hover:bg-petal-50 rounded p-2.5"
            onClick={() => rotate(1)}>
            <RotateCw size={20} />
          </button>
          <button
            type="button"
            title="사진 전체 보기"
            aria-label="사진 전체 보기"
            className="hover:bg-petal-50 rounded p-2"
            onClick={resetFrame}>
            <Scan size={20} />
          </button>
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.01}
            value={zoom}
            aria-label="확대/축소"
            className="min-w-0 flex-1 accent-red-900"
            onChange={(e) => {
              const next = Number(e.target.value);
              setPan(
                constrain((pan.x * next) / zoom, (pan.y * next) / zoom, next),
              );
              setZoom(next);
            }}
          />
          <span className="w-12 text-right text-sm tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
        </div>
      )}
      {error && (
        <p role="alert" className="px-4 text-red-800">
          표지를 만들 수 없습니다. 다시 시도해주세요.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-amber-900/10 p-4">
        {onRetake && (
          <button
            type="button"
            className={secondary + ' mr-auto'}
            onClick={onRetake}>
            다시 촬영
          </button>
        )}
        <button type="button" className={secondary} onClick={onClose}>
          취소
        </button>
        <button
          type="button"
          className={primary}
          disabled={saving}
          onClick={confirm}>
          적용
        </button>
      </div>
    </>
  );
}
