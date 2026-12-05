import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Modal from './Modal.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export default function ConfirmButton({
  onConfirm,
  children = 'Delete',
  title = 'Please confirm',
  message = 'Are you sure? This cannot be undone.',
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  danger = true,
  className = 'btn btn-danger',
  disabled = false,
  ariaLabel,
}) {
  const { t } = useLocale();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm();
      setOpen(false);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  function handleClose() {
    if (!busy) setOpen(false); // do not close while the action is running
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-label={t(ariaLabel)}
      >
        {typeof children === 'string' ? t(children) : children}
      </button>

      <Modal
        open={open}
        onClose={handleClose}
        title={t(title)}
        size="small"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={busy}>
              {t(cancelLabel)}
            </button>
            <button
              type="button"
              className={danger ? 'btn btn-danger' : 'btn btn-primary'}
              onClick={handleConfirm}
              disabled={busy}
            >
              {busy ? t('Please wait...') : t(confirmLabel)}
            </button>
          </>
        }
      >
        {typeof message === 'string' ? <p className="confirm-message">{t(message)}</p> : message}
      </Modal>
    </>
  );
}
