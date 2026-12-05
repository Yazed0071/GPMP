import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import FormField from '../common/FormField.jsx';

// "2026-2027": four digits, a dash, and the next year
function isAcademicYear(value) {
  const match = /^(\d{4})-(\d{4})$/.exec(value);
  return Boolean(match) && Number(match[2]) === Number(match[1]) + 1;
}

export default function ProjectForm({ initialValues = {}, submitLabel = 'Save', onSubmit, onCancel }) {
  const { t } = useLocale();
  const [title, setTitle] = useState(initialValues.title || '');
  const [description, setDescription] = useState(initialValues.description || '');
  const [academicYear, setAcademicYear] = useState(initialValues.academicYear || '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  function validate() {
    const found = {};
    if (!title.trim()) found.title = 'Please enter the project title';
    if (!description.trim()) found.description = 'Please describe the project';
    if (academicYear.trim() && !isAcademicYear(academicYear.trim())) {
      found.academicYear = 'Academic year must look like 2026-2027';
    }
    return found;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setFormError('');
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        academicYear: academicYear.trim() || undefined,
      });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {formError && <div className="alert alert-error">{t(formError)}</div>}

      <FormField
        id="project-title"
        label={t('Project title')}
        required
        maxLength={200}
        value={title}
        error={errors.title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={t('e.g. Smart Campus Navigation App')}
      />
      <FormField
        id="project-description"
        label={t('Description')}
        as="textarea"
        rows={5}
        required
        maxLength={5000}
        value={description}
        error={errors.description}
        hint={t('What problem does the project solve, who will use it and what will you build?')}
        onChange={(event) => setDescription(event.target.value)}
      />
      <FormField
        id="project-year"
        label={t('Academic year')}
        value={academicYear}
        error={errors.academicYear}
        hint={t('Leave empty to use the current academic year.')}
        placeholder="2026-2027"
        onChange={(event) => setAcademicYear(event.target.value)}
      />

      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>{t('Cancel')}</button>
        )}
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? t('Saving...') : t(submitLabel)}
        </button>
      </div>
    </form>
  );
}
