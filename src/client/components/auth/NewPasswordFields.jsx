// NewPasswordFields: the "new password" and "confirm password" boxes with the live password
// rules. Used by the reset-password page, the profile page and the administrator's user forms.
import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Icon from '../common/Icon.jsx';
import PasswordInput from './PasswordInput.jsx';
import PasswordRules from './PasswordRules.jsx';
import { generatePassword } from './passwordPolicy.js';
import '../../styles/auth.css';

export default function NewPasswordFields({
  idPrefix,
  password,
  confirm,
  onPasswordChange,
  onConfirmChange,
  errors = {},
  label = 'New password',
  allowGenerate = false,
  requireStrength = true,
  disabled = false,
}) {
  const { t } = useLocale();
  const [generated, setGenerated] = useState('');
  const [copied, setCopied] = useState(false);

  const passwordId = `${idPrefix}-password`;
  const confirmId = `${idPrefix}-confirm`;
  const rulesId = `${idPrefix}-rules`;

  function handleGenerate() {
    const newPassword = generatePassword();
    setGenerated(newPassword);
    setCopied(false);
    onPasswordChange(newPassword);
    onConfirmChange(newPassword);
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
    } catch {
      // The browser blocked the clipboard; the password is still visible to copy by hand
    }
  }

  // The generated password is shown only while the box still contains it
  const showGenerated = generated && generated === password;

  return (
    <>
      <div className={`form-field ${errors.password ? 'has-error' : ''}`.trim()}>
        <div className="auth-label-row">
          <label htmlFor={passwordId}>
            {t(label)}
            <span className="required" aria-hidden="true">
              {' '}*
            </span>
          </label>
          {allowGenerate && (
            <button type="button" className="link-button auth-small-link" onClick={handleGenerate} disabled={disabled}>
              <Icon name="refresh" size={14} />{' ' + t('Generate')}</button>
          )}
        </div>
        <PasswordInput
          id={passwordId}
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
          autoComplete="new-password"
          required
          disabled={disabled}
          invalid={Boolean(errors.password)}
          describedBy={[rulesId, errors.password && `${passwordId}-error`].filter(Boolean).join(' ')}
        />
        {showGenerated && (
          <div className="auth-generated">
            <span>{t('Generated password:') + ' '}<code>{generated}</code>
            </span>
            <button type="button" className="btn btn-secondary btn-small" onClick={handleCopy}>
              <Icon name={copied ? 'check' : 'paperclip'} size={14} /> {copied ? t('Copied') : t('Copy')}
            </button>
          </div>
        )}
        {requireStrength ? (
          <PasswordRules id={rulesId} password={password} />
        ) : (
          <p className="field-hint" id={rulesId}>{t('You can choose a simpler initial password.')}</p>
        )}
        {errors.password && (
          <p className="field-error" id={`${passwordId}-error`}>
            {t(errors.password)}
          </p>
        )}
      </div>

      <div className={`form-field ${errors.confirm ? 'has-error' : ''}`.trim()}>
        <label htmlFor={confirmId}>{t('Confirm {label}', { label: t(label).toLowerCase() })}
          <span className="required" aria-hidden="true">
            {' '}*
          </span>
        </label>
        <PasswordInput
          id={confirmId}
          value={confirm}
          onChange={(event) => onConfirmChange(event.target.value)}
          autoComplete="new-password"
          required
          disabled={disabled}
          invalid={Boolean(errors.confirm)}
          describedBy={errors.confirm ? `${confirmId}-error` : undefined}
        />
        {errors.confirm && (
          <p className="field-error" id={`${confirmId}-error`}>
            {t(errors.confirm)}
          </p>
        )}
      </div>
    </>
  );
}
