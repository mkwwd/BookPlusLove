'use client';

import { X } from 'lucide-react';

function openDialog(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
  return () => dialog.close();
}

export default function Modal({
  title,
  onClose,
  children,
  footer,
  nativeDialog = false,
  busy = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  nativeDialog?: boolean;
  busy?: boolean;
}) {
  const panel = (
    <div
      className={`flex w-full ${nativeDialog ? 'max-h-[90dvh] max-w-[640px]' : 'max-h-[90vh] max-w-2xl'} flex-col overflow-hidden rounded-lg border border-amber-900/20 bg-white shadow-lg`}>
      <div className="flex shrink-0 items-center justify-between border-b border-amber-900/10 px-6 py-4 sm:px-8">
        <h3 className="font-serif text-2xl text-amber-950">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="닫기"
          className="text-amber-800 hover:text-red-800">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto p-6 has-[>[data-admin-consent]]:flex has-[>[data-admin-consent]]:flex-col has-[>[data-admin-consent]]:p-0 has-[>[data-edit-book]]:pb-0 sm:p-8">
        {children}
      </div>
      {footer && (
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-amber-900/10 bg-white px-6 py-4 sm:px-8">
          {footer}
        </div>
      )}
    </div>
  );
  return nativeDialog ? (
    <dialog
      ref={openDialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="fixed inset-0 m-auto w-full max-w-2xl bg-transparent p-4 backdrop:bg-black/40">
      {panel}
    </dialog>
  ) : (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      {panel}
    </div>
  );
}
