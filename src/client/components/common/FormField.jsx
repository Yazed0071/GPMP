import { useLocale } from '../../context/LocaleContext.jsx';
export default function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  as = 'input',
  children,
  className = '',
  ...rest
}) {
  const { t } = useLocale();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');

  let control = children;
  if (!children) {
    const Tag = as === 'textarea' ? 'textarea' : 'input';
    control = (
      <Tag
        id={id}
        name={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...rest}
      />
    );
  }

  return (
    <div className={`form-field ${error ? 'has-error' : ''} ${className}`.trim()}>
      <label htmlFor={id}>
        {t(label)}
        {required && (
          <span className="required" aria-hidden="true">
            {' '}*
          </span>
        )}
      </label>
      {control}
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {t(hint)}
        </p>
      )}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {t(error)}
        </p>
      )}
    </div>
  );
}
