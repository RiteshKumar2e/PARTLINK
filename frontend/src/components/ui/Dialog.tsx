import { useEffect, useRef } from 'react';

/** Accessible modal built on the native <dialog> element (focus trap, Esc, backdrop). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`dialog${wide ? ' dialog--wide' : ''}`}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="dialog-title"
    >
      {open && (
        <>
          <div className="dialog__header">
            <h2 id="dialog-title">{title}</h2>
          </div>
          <div className="dialog__body">{children}</div>
          {footer && <div className="dialog__footer">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  tone = 'primary',
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  tone?: 'primary' | 'danger' | 'accent';
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const cls = tone === 'danger' ? 'btn btn--danger-solid' : tone === 'accent' ? 'btn btn--accent' : 'btn btn--primary';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={cls} onClick={onConfirm} disabled={busy}>
            {busy && <span className="spinner" aria-hidden />} {confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
