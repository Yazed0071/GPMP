import { useLocale } from '../../context/LocaleContext.jsx';
export default function Loading({ text = 'Loading...', fullPage = false, inline = false }) {
  const { t } = useLocale();
  if (inline) {
    return (
      <span className="loading-inline" role="status">
        <span className="spinner spinner-small" aria-hidden="true" />
        {text && <span>{t(text)}</span>}
      </span>
    );
  }
  return (
    <div className={fullPage ? 'loading loading-full' : 'loading'} role="status">
      <span className="spinner" aria-hidden="true" />
      {text && <p>{t(text)}</p>}
    </div>
  );
}
