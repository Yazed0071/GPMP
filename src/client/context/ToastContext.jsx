import { useLocale } from './LocaleContext.jsx';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import Icon from '../components/common/Icon.jsx';

const ToastContext = createContext(null);

// How long each kind of toast stays visible (milliseconds)
const DURATION = { success: 3500, info: 4000, error: 6000 };
const ICONS = { success: 'check', info: 'info', error: 'alert' };

let nextId = 1;

export function ToastProvider({ children }) {
  const { t } = useLocale();
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (type, message) => {
      // Accept a plain string or an Error/ApiError object
      const text =
        typeof message === 'string' ? message : message?.message || 'Something went wrong.';
      const id = nextId++;
      // Keep at most 4 toasts on screen
      setToasts((list) => [...list.slice(-3), { id, type, text }]);
      setTimeout(() => dismiss(id), DURATION[type]);
    },
    [dismiss]
  );

  // useMemo keeps the same object between renders, so pages can safely use it in effects
  const value = useMemo(
    () => ({
      success: (msg) => show('success', msg),
      error: (msg) => show('error', msg),
      info: (msg) => show('info', msg),
    }),
    [show]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.type}`}>
            <span className="toast-icon">
              <Icon name={ICONS[toast.type]} size={18} />
            </span>
            <span className="toast-text">{t(toast.text)}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => dismiss(toast.id)}
              aria-label={t('Close message')}
            >
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}
