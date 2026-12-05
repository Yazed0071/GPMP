import { useLocale } from '../../context/LocaleContext.jsx';
import { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';
import FormField from '../common/FormField.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import GroupSelect from '../common/GroupSelect.jsx';
import Icon from '../common/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useMyGroups } from '../../hooks/useMyGroups.js';
import { createAnnouncement, updateAnnouncement } from '../../api/announcements.js';
import { TARGET_ROLE_LABELS } from './audience.js';
import { useSavedDraft } from '../../hooks/useSavedDraft.js';
import { emailPayload, emailResultMessage } from '../../utils/emailOptions.js';

const EMPTY_FORM = { title: '', content: '', audience: 'everyone', groupId: null, groupRole: 'All' };

// Who can be chosen inside one group
const GROUP_ROLE_OPTIONS = [
  { value: 'All', label: 'Everyone in the group' },
  { value: 'Student', label: 'Students only' },
];

// Read older browser drafts once; the next Save draft moves them to the database.
function draftKey(userId) {
  return `gpmp_announcement_draft_${userId}`;
}
function readDraft(userId) {
  try {
    const saved = localStorage.getItem(draftKey(userId));
    return saved ? { ...EMPTY_FORM, ...JSON.parse(saved) } : null;
  } catch {
    return null;
  }
}
function removeDraft(userId) {
  try {
    localStorage.removeItem(draftKey(userId));
  } catch {
    // nothing to do
  }
}

// Announcement from the API -> form values
function formFromAnnouncement(announcement) {
  if (announcement.group) {
    return {
      title: announcement.title,
      content: announcement.content,
      audience: 'group',
      groupId: announcement.group.id,
      groupRole: announcement.targetRole,
    };
  }
  return {
    title: announcement.title,
    content: announcement.content,
    audience: announcement.targetRole === 'All' ? 'everyone' : announcement.targetRole,
    groupId: null,
    groupRole: 'All',
  };
}

export default function AnnouncementFormModal({ open, onClose, announcement, onSaved }) {
  const { t } = useLocale();
  const { user } = useAuth();
  const toast = useToast();
  const { groups, loading: groupsLoading } = useMyGroups();
  const isAdmin = user.role === 'Administrator';
  const isNew = !announcement;

  const [form, setForm] = useState(EMPTY_FORM);
  const [emailChoice, setEmailChoice] = useState('none');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const draft = useSavedDraft('announcement', 0, (data) => {
    const saved = data || readDraft(user.id);
    const start = { title: saved?.title ?? '', content: saved?.content ?? '',
      audience: saved?.audience || 'everyone', groupId: saved?.groupId || null, groupRole: saved?.groupRole || 'All' };
    setForm(isAdmin ? start : { ...start, audience: 'group' });
    setDraftRestored(Boolean(saved));
  }, open && isNew);

  // Fill the form every time the modal opens
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError('');
    setEmailChoice('none');
    if (announcement) {
      setForm(formFromAnnouncement(announcement));
      setDraftRestored(false);
      return;
    }
    setForm(isAdmin ? EMPTY_FORM : { ...EMPTY_FORM, audience: 'group' });
    setDraftRestored(false);
  }, [open, announcement, user.id, isAdmin]);

  function setField(name, value) {
    setForm((old) => ({ ...old, [name]: value }));
    if (['audience', 'groupId', 'groupRole'].includes(name)) setEmailChoice('none');
    setErrors((old) => ({ ...old, [name]: undefined }));
  }

  const toGroup = !isAdmin || form.audience === 'group';
  const noGroups = !isAdmin && !groupsLoading && groups.length === 0;

  // Keeps an unusual existing value (e.g. "Examiner" in a group) selectable when editing
  const groupRoleOptions = GROUP_ROLE_OPTIONS.some((o) => o.value === form.groupRole)
    ? GROUP_ROLE_OPTIONS
    : [...GROUP_ROLE_OPTIONS, { value: form.groupRole, label: `${TARGET_ROLE_LABELS[form.groupRole]} only` }];

  // exceptional flow: incomplete content -> ask for a correction
  function validate() {
    const found = {};
    if (!form.title.trim()) found.title = 'Title is required';
    if (!form.content.trim()) found.content = 'Content is required';
    if (toGroup && !form.groupId) found.groupId = 'Please choose a group';
    setErrors(found);
    return Object.keys(found).length === 0;
  }

  // Form values -> the body the API expects
  function buildPayload() {
    const base = { title: form.title.trim(), content: form.content.trim(), ...emailPayload(emailChoice) };
    if (toGroup) return { ...base, targetRole: form.groupRole, groupId: form.groupId };
    return { ...base, targetRole: form.audience === 'everyone' ? 'All' : form.audience, groupId: null };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;

    setSaving(true);
    try {
      const saved = isNew
        ? await createAnnouncement({ ...buildPayload(), ...draft.publishFields })
        : await updateAnnouncement(announcement.id, buildPayload());
      if (isNew) {
        removeDraft(user.id);
        draft.published();
      }
      onSaved(saved, isNew);
      const delivery = emailResultMessage(saved.emailAnnouncement);
      if (delivery) toast.info(delivery);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDraft() {
    setSaving(true);
    setFormError('');
    try {
      await draft.save(form);
      removeDraft(user.id);
      toast.success('Draft saved to your account. You can finish it later.');
      onClose();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDiscardDraft() {
    setSaving(true);
    try {
      await draft.discard();
      removeDraft(user.id);
      setForm(isAdmin ? EMPTY_FORM : { ...EMPTY_FORM, audience: 'group' });
      setEmailChoice('none');
      setDraftRestored(false);
      setFormError('');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isNew ? t('New announcement') : t('Edit announcement')}
      size="medium"
      closeOnBackdrop={false}
    >
      <form className="form" onSubmit={handleSubmit} noValidate>
        {formError && <div className="alert alert-error">{t(formError)}</div>}
        {draft.error && <div className="alert alert-error">{t('Could not load your draft:') + ' '}{t(draft.error)}{' '}
          <button type="button" className="link-button" onClick={draft.retry}>{t('Retry')}</button></div>}
        {draft.loading && <p role="status">{t('Loading saved draft...')}</p>}
        <fieldset className="draft-fields" disabled={saving || draft.loading || Boolean(draft.error)}>

        {draftRestored && (
          <div className="alert alert-info ann-draft-note">
            <Icon name="info" size={18} />
            <span>{t('Your saved draft was restored.')}</span>
            <button type="button" className="link-button" onClick={handleDiscardDraft}>{t('Discard draft')}</button>
          </div>
        )}

        {noGroups && (
          <div className="alert alert-warning">{t('You can post announcements once you supervise a group.')}</div>
        )}

        <FormField
          id="ann-title"
          label={t('Title')}
          required
          maxLength={200}
          placeholder={t('e.g. Final report submission deadline')}
          value={form.title}
          onChange={(e) => setField('title', e.target.value)}
          error={errors.title}
        />

        <FormField
          id="ann-content"
          label={t('Content')}
          as="textarea"
          required
          rows={6}
          maxLength={10000}
          placeholder={t('Write the details your audience needs to know...')}
          value={form.content}
          onChange={(e) => setField('content', e.target.value)}
          error={errors.content}
        />

        {isAdmin && (
          <FormField id="ann-audience" label={t('Who should see it?')}>
            <select id="ann-audience" value={form.audience} onChange={(e) => setField('audience', e.target.value)}>
              <option value="everyone">{t('Everyone')}</option>
              <option value="Student">{t('All students')}</option>
              <option value="Supervisor">{t('All supervisors')}</option>
              <option value="Examiner">{t('All examiners')}</option>
              <option value="group">{t('One group')}</option>
            </select>
          </FormField>
        )}

        {toGroup && (
          <div className="form-row">
            <div className={errors.groupId ? 'form-field has-error' : 'form-field'}>
              <GroupSelect id="ann-group" value={form.groupId} onChange={(id) => setField('groupId', id)} />
              {errors.groupId && <p className="field-error">{t(errors.groupId)}</p>}
            </div>
            <FormField id="ann-group-role" label={t('Who in the group?')}>
              <select id="ann-group-role" value={form.groupRole} onChange={(e) => setField('groupRole', e.target.value)}>
                {groupRoleOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.label)}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
        )}

        <EmailOptions
          role={user.role}
          value={emailChoice}
          onChange={setEmailChoice}
          idPrefix="announcement"
          disabled={saving}
          staffHint={toGroup || form.audience !== 'everyone'
            ? 'Active recipients in the selected audience will receive this announcement by email.'
            : 'All other active accounts will receive this announcement by email.'}
        />

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>{t('Cancel')}</button>
          {isNew && (
            <button type="button" className="btn btn-secondary" onClick={handleSaveDraft} disabled={saving}>{t('Save draft')}</button>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving || noGroups}>
            {saving ? t('Saving...') : isNew ? t('Publish') : t('Save changes')}
          </button>
        </div>
        </fieldset>
      </form>
    </Modal>
  );
}
