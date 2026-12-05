import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from '../common/Icon.jsx';

export default function PreferenceControls({ className = '' }) {
  const { t, language, setLanguage, theme, setTheme } = useLocale();
  const arabic = language === 'ar';
  const dark = theme === 'dark';
  const themeLabel = dark ? t('Switch to light mode') : t('Switch to dark mode');

  return (
    <div className={`preference-controls ${className}`.trim()} role="group" aria-label={t('Appearance and language')}>
      <button
        type="button"
        className="btn btn-ghost btn-small preference-language"
        onClick={() => setLanguage(arabic ? 'en' : 'ar')}
        aria-label={arabic ? 'التبديل إلى الإنجليزية' : 'Switch to Arabic'}
        title={arabic ? 'التبديل إلى الإنجليزية' : 'Switch to Arabic'}
      >
        <span lang={arabic ? 'en' : 'ar'}>{arabic ? 'English' : 'العربية'}</span>
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-icon preference-theme"
        onClick={() => setTheme(dark ? 'light' : 'dark')}
        aria-label={themeLabel}
        title={themeLabel}
      >
        <Icon name={dark ? 'sun' : 'moon'} size={18} />
      </button>
    </div>
  );
}
