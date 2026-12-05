// PasswordInput: a password box with an eye button that shows or hides the password.
import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Icon from '../common/Icon.jsx';
import '../../styles/auth.css';

export default function PasswordInput({ id, invalid = false, describedBy, ...rest }) {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);

  return (
    <div className="auth-password">
      <input
        id={id}
        name={id}
        type={visible ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy || undefined}
        autoCapitalize="none"
        spellCheck={false}
        {...rest}
      />
      <button
        type="button"
        className="auth-password-toggle"
        onClick={() => setVisible((isVisible) => !isVisible)}
        aria-label={visible ? t('Hide password') : t('Show password')}
        aria-controls={id}
        aria-pressed={visible}
        title={visible ? t('Hide password') : t('Show password')}
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </div>
  );
}
