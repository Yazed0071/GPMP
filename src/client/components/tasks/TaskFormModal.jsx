import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Modal from '../common/Modal.jsx';
import FormField from '../common/FormField.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { createTask, getAssignees, updateTask } from '../../api/tasks.js';
import { todayISO } from '../../utils/format.js';
import { useSavedDraft } from '../../hooks/useSavedDraft.js';
import { emailPayload, emailResultMessage } from '../../utils/emailOptions.js';

export default function TaskFormModal({ open, onClose, groupId, task, onSaved }) {
  const { t } = useLocale();
  return (
    <Modal open={open} onClose={onClose} title={task ? t('Edit task') : t('New task')} closeOnBackdrop={false}>
      {/* The form is created fresh every time the modal opens, so it starts with the right values */}
      {open && <TaskForm key={`${groupId}:${task?.id || 'new'}`} groupId={groupId} task={task} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function TaskForm({ groupId, task, onClose, onSaved }) {
  const { t } = useLocale();
  const { user } = useAuth();
  const toast = useToast();
  const isEdit = Boolean(task);

  const [values, setValues] = useState({
    title: task?.title || '',
    description: task?.description || '',
    dueDate: task?.dueDate || '',
    isMilestone: task?.isMilestone || false,
    assignedToStudentId: task?.assignedTo?.studentId ? String(task.assignedTo.studentId) : '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [emailChoice, setEmailChoice] = useState('none');
  const draft = useSavedDraft('task', groupId, (data) => {
    setValues({ title: data?.title ?? '', description: data?.description ?? '', dueDate: data?.dueDate ?? '',
      isMilestone: data?.isMilestone ?? false, assignedToStudentId: data?.assignedToStudentId ?? '' });
  }, !isEdit);

  async function saveForLater() {
    setSaving(true);
    setFormError('');
    try {
      await draft.save(values);
      toast.success('Task draft saved. You can finish it later.');
      onClose();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function discardDraft() {
    setSaving(true);
    try {
      await draft.discard();
      setValues({ title: '', description: '', dueDate: '', isMilestone: false, assignedToStudentId: '' });
      setEmailChoice('none');
      setFormError('');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // The students of the group, for the "Assign to" list
  const { data: students, loading: loadingStudents } = useApi(() => getAssignees(groupId), [groupId]);

  function setValue(name, value) {
    setValues((old) => ({ ...old, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
  }

  // Same rules as the backend, so the user sees problems before sending
  function validate() {
    const found = {};
    if (!values.title.trim()) found.title = 'Please enter a task title.';
    const dateChanged = values.dueDate !== (task?.dueDate || '');
    if (values.dueDate && dateChanged && values.dueDate < todayISO()) {
      found.dueDate = 'The due date cannot be in the past.';
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;

    const data = {
      title: values.title.trim(),
      description: values.description.trim(),
      dueDate: values.dueDate || null,
      isMilestone: values.isMilestone,
      assignedToStudentId: values.assignedToStudentId ? Number(values.assignedToStudentId) : null,
      ...emailPayload(emailChoice),
    };

    setSaving(true);
    try {
      const saved = isEdit ? await updateTask(task.id, data) : await createTask({ ...data, groupId, ...draft.publishFields });
      draft.published();
      setEmailChoice('none');
      toast.success(isEdit ? 'Task updated' : 'Task created and the team was notified');
      const emailMessage = emailResultMessage(saved.emailAnnouncement);
      if (emailMessage) toast.info(emailMessage);
      onSaved?.(saved);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // A past due date that is being kept (editing an overdue task) must stay selectable
  const minDate = task?.dueDate && task.dueDate < todayISO() ? undefined : todayISO();

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {formError && <div className="alert alert-error">{t(formError)}</div>}
      {draft.error && <div className="alert alert-error">{t('Could not load your draft:') + ' '}{t(draft.error)}{' '}
        <button type="button" className="link-button" onClick={draft.retry}>{t('Retry')}</button></div>}
      {draft.loading && <p role="status">{t('Loading saved draft...')}</p>}
      <fieldset className="draft-fields" disabled={saving || draft.loading || Boolean(draft.error)}>
      {draft.draft && (
        <div className="alert alert-info">{t('Your saved draft was restored.')}{' '}
          <button type="button" className="link-button" onClick={discardDraft}>{t('Discard draft')}</button>
        </div>
      )}

      <FormField
        id="task-title"
        label={t('Title')}
        required
        maxLength={200}
        placeholder={t('e.g. Chapter 4 - Implementation')}
        value={values.title}
        onChange={(e) => setValue('title', e.target.value)}
        error={errors.title}
      />

      <FormField
        id="task-description"
        label={t('Description')}
        as="textarea"
        rows={4}
        placeholder={t('What needs to be done?')}
        value={values.description}
        onChange={(e) => setValue('description', e.target.value)}
      />

      <div className="form-row">
        <FormField
          id="task-due-date"
          label={t('Due date')}
          type="date"
          min={minDate}
          value={values.dueDate}
          onChange={(e) => setValue('dueDate', e.target.value)}
          error={errors.dueDate}
        />

        <FormField id="task-assignee" label={t('Assign to')}>
          <select
            id="task-assignee"
            value={values.assignedToStudentId}
            onChange={(e) => setValue('assignedToStudentId', e.target.value)}
            disabled={loadingStudents}
          >
            <option value="">{loadingStudents ? t('Loading students...') : t('Whole team (not assigned)')}</option>
            {(students || []).map((student) => (
              <option key={student.studentId} value={String(student.studentId)}>
                {student.name}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <label className="checkbox">
        <input
          type="checkbox"
          checked={values.isMilestone}
          onChange={(e) => setValue('isMilestone', e.target.checked)}
        />{t('This is a milestone (a key moment of the project)')}</label>

      <EmailOptions role={user?.role} value={emailChoice} onChange={setEmailChoice} disabled={saving}
        idPrefix="task-email" staffHint="Emails the team members and their supervisor." />

      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>{t('Cancel')}</button>
        {!isEdit && <button type="button" className="btn btn-secondary" onClick={saveForLater}>{t('Save draft')}</button>}
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? t('Saving...') : isEdit ? t('Save changes') : t('Create task')}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
