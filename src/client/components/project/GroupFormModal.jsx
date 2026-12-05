import { useLocale } from '../../context/LocaleContext.jsx';
import { useMemo, useState } from 'react';
import Modal from '../common/Modal.jsx';
import FormField from '../common/FormField.jsx';
import Loading from '../common/Loading.jsx';
import ErrorMessage from '../common/ErrorMessage.jsx';
import Avatar from '../common/Avatar.jsx';
import Icon from '../common/Icon.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { createGroup, getAvailableStudents, updateGroup } from '../../api/groups.js';
import { getSupervisors } from '../../api/supervisors.js';
import { getExaminers as listExaminers } from '../../api/examiners.js';
import { getExaminers } from '../../utils/examiners.js';
import { plural } from '../../utils/format.js';

async function loadOptions() {
  const [supervisors, examiners, students] = await Promise.all([
    getSupervisors(),
    listExaminers(),
    getAvailableStudents(),
  ]);
  return { supervisors, examiners, students };
}

// "Dr. Ahmed Alotaibi (2/3 groups)" + a note when the supervisor cannot take this group
function supervisorLabel(supervisor, isCurrent, t) {
  let label = t('{name} ({current}/{maximum} groups)', { name: supervisor.name, current: supervisor.currentGroups, maximum: supervisor.numberOfGroups });
  if (!supervisor.hasCapacity && !isCurrent) label += t(' - full');
  else if (!supervisor.isAvailable) label += t(' - not taking new groups');
  return label;
}

function GroupForm({ group, onCancel, onSaved }) {
  const { t } = useLocale();
  const toast = useToast();
  const { data: options, loading, error, reload } = useApi(loadOptions, []);

  const [name, setName] = useState(group?.name || '');
  const [projectStage, setProjectStage] = useState(group?.projectStage || '');
  const [supervisorId, setSupervisorId] = useState(group?.supervisor ? String(group.supervisor.id) : '');
  const assignedExaminers = getExaminers(group);
  const [examinerIds, setExaminerIds] = useState(() => assignedExaminers.map(({ id }) => id));
  const [selectedIds, setSelectedIds] = useState(() => (group?.members || []).map((m) => m.studentId));
  const [search, setSearch] = useState('');
  const [nameError, setNameError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Everyone who can be a member: the current members plus the students without a group
  const candidates = useMemo(() => {
    const current = (group?.members || []).map((member) => ({ ...member, isMember: true }));
    const free = (options?.students || []).filter((s) => !current.some((m) => m.studentId === s.studentId));
    return [...current, ...free];
  }, [group, options]);

  // Deactivated supervisors are hidden, unless one is still assigned to this group
  const supervisorOptions = (options?.supervisors || []).filter(
    (supervisor) => supervisor.isActive || supervisor.id === group?.supervisor?.id
  );

  const availableExaminers = (options?.examiners || []).filter((examiner) => examiner.isActive !== false);
  const examinerOptions = [
    ...availableExaminers,
    ...assignedExaminers.filter((examiner) => !availableExaminers.some(({ id }) => id === examiner.id)),
  ];

  const visibleCandidates = candidates.filter((student) =>
    `${student.name} ${student.email}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  function toggleExaminer(examinerId) {
    setExaminerIds((ids) => ids.includes(examinerId)
      ? ids.filter((id) => id !== examinerId)
      : [...ids, examinerId]);
  }

  function toggleStudent(studentId) {
    setSelectedIds((ids) => (ids.includes(studentId) ? ids.filter((id) => id !== studentId) : [...ids, studentId]));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!name.trim()) {
      setNameError('Please enter a group name');
      return;
    }
    setNameError('');
    setFormError('');
    setSaving(true);

    const data = {
      name: name.trim(),
      projectStage: projectStage || null,
      supervisorId: supervisorId ? Number(supervisorId) : null,
      examinerIds,
      studentIds: selectedIds,
    };
    try {
      const saved = group ? await updateGroup(group.id, data) : await createGroup(data);
      toast.success(group ? 'Group saved.' : t('Group "{name}" created.', { name: saved.name }));
      onSaved(saved);
    } catch (err) {
      // "A group with this name already exists" belongs next to the name field
      if (err.message === 'A group with this name already exists') setNameError(err.message);
      else setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {formError && <div className="alert alert-error">{t(formError)}</div>}

      <FormField
        id="group-name"
        label={t('Group name')}
        required
        maxLength={100}
        value={name}
        error={nameError}
        placeholder={t('e.g. Team Delta')}
        onChange={(event) => setName(event.target.value)}
      />

      <FormField id="group-project-stage" label={t('Project stage')}>
        <select id="group-project-stage" value={projectStage} onChange={(event) => setProjectStage(event.target.value)}>
          <option value="">{t('Not set')}</option>
          <option value="GP1">GP1</option>
          <option value="GP2">GP2</option>
        </select>
      </FormField>

      <FormField id="group-supervisor" label={t('Supervisor')} hint={t('Leave unassigned if the group should request a supervisor during the semester request period.')}>
        <select id="group-supervisor" value={supervisorId} onChange={(event) => setSupervisorId(event.target.value)}>
          <option value="">{t('No supervisor yet')}</option>
          {supervisorOptions.map((supervisor) => {
            const isCurrent = group?.supervisor?.id === supervisor.id;
            return (
              <option
                key={supervisor.id}
                value={String(supervisor.id)}
                disabled={!supervisor.hasCapacity && !isCurrent}
              >
                {supervisorLabel(supervisor, isCurrent, t)}
              </option>
            );
          })}
        </select>
      </FormField>

      <fieldset className="form-field proj-fieldset" aria-describedby="group-examiner-hint">
        <legend className="label mb-1">{t('Examiners')}</legend>
        <p id="group-examiner-hint" className="field-hint">{t('Every assigned examiner must approve the proposal after the supervisor.')}</p>
        <div className="proj-member-picker">
          {examinerOptions.length === 0 ? (
            <p className="muted small text-center mt-1 mb-1">{t('No examiners are available.')}</p>
          ) : (
            examinerOptions.map((examiner) => (
              <label key={examiner.id} className="proj-member-option">
                <input
                  type="checkbox"
                  checked={examinerIds.includes(examiner.id)}
                  onChange={() => toggleExaminer(examiner.id)}
                />
                <Avatar name={examiner.name} size="small" />
                <span className="proj-person">
                  <strong>{examiner.name}</strong>
                  <span className="meta">
                    {examiner.department && <span>{examiner.department}</span>}
                    {examiner.groupCount != null && <span>{plural(examiner.groupCount, 'group')}</span>}
                    {examiner.isActive === false && <span>{t('Inactive')}</span>}
                  </span>
                </span>
              </label>
            ))
          )}
        </div>
      </fieldset>

      <div className="form-field">
        <div className="row row-between">
          <label htmlFor="group-student-search">{t('Members')}</label>
          <span className="muted small">{plural(selectedIds.length, 'student')}{' ' + t('selected')}</span>
        </div>
        <div className="input-with-icon">
          <Icon name="search" size={16} />
          <input
            id="group-student-search"
            type="search"
            placeholder={t('Search students by name or email')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="proj-member-picker" role="group" aria-label={t('Students')}>
          {visibleCandidates.length === 0 ? (
            <p className="muted small text-center mt-1 mb-1">
              {candidates.length === 0 ? t('All students are already in a group.') : t('No student matches your search.')}
            </p>
          ) : (
            visibleCandidates.map((student) => (
              <label key={student.studentId} className="proj-member-option">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(student.studentId)}
                  onChange={() => toggleStudent(student.studentId)}
                />
                <Avatar name={student.name} size="small" />
                <span className="proj-person">
                  <strong>{student.name}</strong>
                  <span className="meta">
                    <span className="truncate">{student.email}</span>
                    {student.major && <span>{student.major}</span>}
                  </span>
                </span>
                {student.isMember && <span className="badge badge-teal">{t('Member')}</span>}
              </label>
            ))
          )}
        </div>
        <p className="field-hint">{t('Only students without a group are listed. Students you untick leave the group.')}</p>
      </div>

      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>{t('Cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? t('Saving...') : group ? t('Save changes') : t('Create group')}
        </button>
      </div>
    </form>
  );
}

export default function GroupFormModal({ open, onClose, group = null, onSaved }) {
  const { t } = useLocale();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={group ? t('Edit {value1}', { value1: group.name }) : t('New group')}
      size="large"
      closeOnBackdrop={false}
    >
      <GroupForm group={group} onCancel={onClose} onSaved={onSaved} />
    </Modal>
  );
}
