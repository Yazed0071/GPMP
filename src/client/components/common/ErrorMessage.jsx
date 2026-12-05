import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from './Icon.jsx';

export default function ErrorMessage({ error, message, title = 'Something went wrong', onRetry }) {
  const { t } = useLocale();
  const text =
    message || (typeof error === 'string' ? error : error?.message) || 'Please try again.';

  return (
    <div className="error-message" role="alert">
      <span className="error-message-icon">
        <Icon name="alert" size={22} />
      </span>
      <div className="error-message-text">
        <strong>{t(title)}</strong>
        <p>{t(text)}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
          <Icon name="refresh" size={16} />{' ' + t('Try again')}</button>
      )}
    </div>
  );
}
