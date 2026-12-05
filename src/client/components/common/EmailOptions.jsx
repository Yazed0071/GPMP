import { useLocale } from '../../context/LocaleContext.jsx';
export default function EmailOptions({ role, value, onChange, disabled, idPrefix, staffHint, allowSupervisorAudience = true }) {
  const { t } = useLocale();
  const isStudent = role === 'Student';
  if (!isStudent && !['Administrator', 'Supervisor', 'Examiner'].includes(role)) return null;

  const hintId = `${idPrefix}-email-hint`;
  const memberOption = ['members', 'Members only'];
  const options = isStudent
    ? [memberOption, ...(allowSupervisorAudience ? [['members-supervisor', 'Members and supervisor']] : [])]
    : [['default', 'Send email announcement']];
  const hint = isStudent
    ? t(allowSupervisorAudience
      ? 'You and the other active group members receive the email. Choose whether to include your assigned supervisor.'
      : 'You and the other active student members receive the email.')
    : [staffHint && t(staffHint), t('You’ll receive a copy.')].filter(Boolean).join(' ');

  return (
    <div className="stack-sm" role="group" aria-label={t('Email announcement')} aria-describedby={hint ? hintId : undefined}>
      {isStudent && <strong>{t('Send email announcement')}</strong>}
      {options.map(([option, label]) => (
        <label className="checkbox" key={option}>
          <input
            type="checkbox"
            checked={value === option}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked ? option : 'none')}
          />
          {t(label)}
        </label>
      ))}
      {hint && <p className="field-hint mb-0" id={hintId}>{hint}</p>}
    </div>
  );
}
