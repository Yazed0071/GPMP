import { useLocale } from '../../context/LocaleContext.jsx';
export default function ProgressBar({
  value = 0,
  label,
  showValue = false,
  color = 'teal',
  size = 'medium',
}) {
  const { t } = useLocale();
  const percent = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

  return (
    <div className="progress-wrap">
      {(label || showValue) && (
        <div className="progress-label">
          {label && <span>{label}</span>}
          {showValue && <strong>{percent}%</strong>}
        </div>
      )}
      <div
        className={`progress progress-${size}`}
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || t('Progress')}
      >
        <div className={`progress-bar progress-${color}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
