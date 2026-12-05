import { useCalendarText } from './calendarText.js';
import { useState } from 'react';
import Modal from '../common/Modal.jsx';
import FormField from '../common/FormField.jsx';
import GroupStageBadge from '../project/GroupStageBadge.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import Icon from '../common/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  EVENT_TYPES,
  EVENT_PRIORITIES,
  createEvent,
  updateEvent,
  checkEventConflicts,
} from '../../api/events.js';
import { toISO, toLocalInput } from '../../utils/format.js';
import { emailPayload, emailResultMessage } from '../../utils/emailOptions.js';

const SHARED = 'shared';

// The form values when the dialog opens
function initialForm({ event, initialStart, groups, defaultGroupId, user }) {
  if (event) {
    return {
      title: event.title,
      type: event.type,
      priority: event.priority || 'Medium',
      start: toLocalInput(event.eventDate),
      end: toLocalInput(event.endDate),
      location: event.location || '',
      description: event.description || '',
      calendars: event.groupId ? [String(event.groupId)] : [SHARED],
    };
  }

  // New event: students use their own group; others the filtered group, else a sensible default
  let calendar = '';
  if (user.role === 'Student') calendar = String(user.groupId);
  else if (defaultGroupId) calendar = String(defaultGroupId);
  else if (user.role === 'Administrator') calendar = SHARED;
  else if (groups.length > 0) calendar = String(groups[0].id);

  return {
    title: '',
    type: calendar === SHARED ? 'Academic' : 'Meeting',
    priority: 'Medium',
    start: toLocalInput(initialStart),
    end: '',
    location: '',
    description: '',
    calendars: calendar ? [calendar] : [],
    emailChoice: 'none',
  };
}

export default function EventFormModal({ event, initialStart, groups, defaultGroupId, user, onClose, onSaved }) {
  const { t, locale } = useCalendarText();
  const toast = useToast();
  const isEdit = Boolean(event);
  const isStudent = user.role === 'Student';
  const isAdmin = user.role === 'Administrator';

  const [form, setForm] = useState(() => initialForm({ event, initialStart, groups, defaultGroupId, user }));
  const [original] = useState(form); // to find out what the user changed
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [saving, setSaving] = useState(false);

  const timesChanged = !isEdit || form.start !== original.start || form.end !== original.end;
  const isShared = form.calendars.includes(SHARED);
  const groupIds = isShared ? [] : form.calendars.map(Number);
  const calendarPayload = isShared ? { groupId: null } : { groupIds };
  const canSendEmailAnnouncement = !isEdit && (isAdmin || (groupIds.length > 0 && form.type !== 'Academic'));

  function update(field, value) {
    const audienceChanged = field === 'calendars' || field === 'type';
    setForm((old) => ({ ...old, ...(audienceChanged ? { emailChoice: 'none' } : {}), [field]: value }));
    // A different time or calendar needs a new conflict check
    if (field === 'start' || field === 'end' || field === 'calendars') setWarning('');
  }

  function toggleGroup(id) {
    const value = String(id);
    update('calendars', form.calendars.includes(value)
      ? form.calendars.filter((selected) => selected !== value)
      : [...form.calendars.filter((selected) => selected !== SHARED), value]);
  }

  function validate() {
    if (!form.title.trim()) return t('Please enter a title for the event.');
    if (!form.start) return t('Please choose when the event starts.');
    const start = new Date(form.start);
    if (form.start !== original.start && start.getTime() < Date.now() - 60 * 1000) {
      return t('The event date cannot be in the past.');
    }
    if (form.end && new Date(form.end) <= start) return t('The end time must be after the start time.');
    if (!isEdit && form.calendars.length === 0) return t('Please select at least one group.');
    return null;
  }

  // The fields for the server. When EDITING, unchanged dates are not sent, so a past event
  // can still be corrected (e.g. its description) without being rejected as "in the past".
  function buildPayload() {
    const payload = {
      title: form.title.trim(),
      type: form.type,
      priority: form.priority,
      location: form.location.trim(),
      description: form.description.trim(),
    };
    if (!isEdit || form.start !== original.start) payload.eventDate = toISO(form.start);
    if (!isEdit || form.end !== original.end) payload.endDate = form.end ? toISO(form.end) : null;
    if (!isEdit) Object.assign(payload, calendarPayload);
    return canSendEmailAnnouncement ? { ...payload, ...emailPayload(form.emailChoice) } : payload;
  }

  async function handleSubmit(submitEvent) {
    submitEvent.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }

    setError('');
    setSaving(true);
    try {
      // warn once about other events at the same time; the second click saves anyway
      if (timesChanged && !warning) {
        const result = await checkEventConflicts({
          eventDate: toISO(form.start),
          endDate: toISO(form.end),
          ...(isEdit ? { groupId: event.groupId } : calendarPayload),
          excludeId: event?.id,
        });
        if (result.warning) {
          setWarning(result.warning);
          return;
        }
      }

      const saved = isEdit ? await updateEvent(event.id, buildPayload()) : await createEvent(buildPayload());
      toast.success(isEdit ? t('Event updated') : groupIds.length > 1
        ? t('Event added to {count} group calendars', { count: groupIds.length }) : t('Event added to the calendar'));
      const delivery = emailResultMessage(saved.emailAnnouncement);
      if (delivery) toast.info(delivery);
      onSaved(saved);
    } catch (err) {
      setError(t(err.message));
    } finally {
      setSaving(false);
    }
  }

  // Which calendar the event goes on (fixed when editing and for students)
  const calendarName = isEdit
    ? event.isShared
      ? t('Shared academic calendar')
      : event.groupName
    : isStudent
      ? groups.find((g) => g.id === user.groupId)?.name || t('My group')
      : null;

  return (
    <Modal open onClose={onClose} title={t(isEdit ? 'Edit event' : 'Add event')} size="medium" closeOnBackdrop={false}>
      <form className="form" onSubmit={handleSubmit} noValidate>
        {error && (
          <div className="alert alert-error" role="alert">
            <Icon name="alert" size={18} /> <span>{error}</span>
          </div>
        )}

        <FormField
          id="event-title"
          label={t("Title")}
          required
          maxLength={200}
          value={form.title}
          onChange={(e) => update('title', e.target.value)}
          placeholder={t("e.g. Weekly supervision meeting")}
        />

        <div className="form-row">
          <FormField
            id="event-type"
            label={t("Type")}
            hint={isStudent ? t('Students can schedule meetings only.') : undefined}
          >
            <select
              id="event-type"
              value={form.type}
              onChange={(e) => update('type', e.target.value)}
              disabled={isStudent}
            >
              {(isStudent ? ['Meeting'] : EVENT_TYPES).map((type) => (
                <option key={type} value={type}>
                  {t(type)}
                </option>
              ))}
            </select>
          </FormField>

          <FormField id="event-priority" label={t("Priority")}>
            <select id="event-priority" value={form.priority} onChange={(e) => update('priority', e.target.value)}>
              {EVENT_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {t(priority)}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        <div className="form-row">
          <FormField
            id="event-start"
            label={t("Starts")}
            required
            type="datetime-local"
            min={isEdit ? undefined : toLocalInput(new Date())}
            value={form.start}
            onChange={(e) => update('start', e.target.value)}
          />
          <FormField
            id="event-end"
            label={t("Ends")}
            type="datetime-local"
            min={form.start || undefined}
            value={form.end}
            onChange={(e) => update('end', e.target.value)}
            hint={t("Optional")}
          />
        </div>

        {calendarName ? (
            <FormField id="event-calendar" label={t("Calendar")}>
              <input id="event-calendar" value={calendarName} readOnly />
            </FormField>
          ) : (
            <fieldset className="cal-calendar-picker" disabled={saving}>
              <legend>{t("Calendar")} <span className="required" aria-hidden="true">*</span></legend>
              {isAdmin && (
                <div className="cal-calendar-scope">
                  <label className="checkbox">
                    <input type="radio" name="event-scope" checked={isShared}
                      onChange={() => update('calendars', [SHARED])} /> {t("Everyone")} </label>
                  <label className="checkbox">
                    <input type="radio" name="event-scope" checked={!isShared}
                      onChange={() => update('calendars', [])} /> {t("Selected groups")} </label>
                </div>
              )}
              {isShared ? (
                <p className="field-hint mb-0">{t("Shared academic calendar")}</p>
              ) : (
                <>
                  <div className="cal-calendar-options" role="group" aria-label={t("Groups")}>
                    {groups.map((group) => (
                      <label className="checkbox" key={group.id}>
                        <input type="checkbox" checked={form.calendars.includes(String(group.id))}
                          onChange={() => toggleGroup(group.id)} />
                        <span>{group.name}</span>
                        <GroupStageBadge stage={group.projectStage} />
                      </label>
                    ))}
                  </div>
                  {groupIds.length > 1 && (
                    <p className="field-hint mb-0">{t("Each group gets its own event, which you can edit separately.")}</p>
                  )}
                </>
              )}
            </fieldset>
          )}

          <FormField
            id="event-location"
            label={t("Location")}
            maxLength={200}
            value={form.location}
            onChange={(e) => update('location', e.target.value)}
            placeholder={t("Room or online meeting link")}
          />

        <FormField
          id="event-description"
          label={t("Description")}
          as="textarea"
          rows={3}
          value={form.description}
          onChange={(e) => update('description', e.target.value)}
          placeholder={t("Agenda, what to prepare...")}
        />

        {warning && (
          <div className="alert alert-warning" role="alert">
            <Icon name="alert" size={18} />
            <span>
              {locale.startsWith('ar') ? t('This time overlaps another event.') : warning} {t('Change the time or choose Save anyway.')}
            </span>
          </div>
        )}

        {canSendEmailAnnouncement && (
          <EmailOptions
            role={user.role}
            value={form.emailChoice}
            onChange={(value) => update('emailChoice', value)}
            idPrefix="event"
            disabled={saving}
            staffHint={isShared
              ? t('Emails active accounts about this shared event.')
              : t('Emails the selected groups and you.')}
          />
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}> {t("Cancel")} </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {t(saving ? 'Saving...' : warning ? 'Save anyway' : isEdit ? 'Save changes' : 'Add event')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
