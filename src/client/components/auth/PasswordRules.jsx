// PasswordRules: a live checklist under a "new password" box. Each rule turns green
// as soon as the typed password meets it.
import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from '../common/Icon.jsx';
import { PASSWORD_CHECKS } from './passwordPolicy.js';
import '../../styles/auth.css';

export default function PasswordRules({ password = '', id }) {
  const { t } = useLocale();
  return (
    <ul className="auth-rules" id={id} aria-label={t('Password rules')}>
      {PASSWORD_CHECKS.map((check) => {
        const met = check.test(password);
        return (
          <li key={check.id} className={met ? 'auth-rule auth-rule-ok' : 'auth-rule'}>
            <Icon name={met ? 'check' : 'x'} size={14} />
            {t(check.label)}
            <span className="sr-only">{met ? t('(done)') : t('(not yet)')}</span>
          </li>
        );
      })}
    </ul>
  );
}
