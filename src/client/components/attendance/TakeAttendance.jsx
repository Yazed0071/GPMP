import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Card from '../common/Card.jsx';
import Avatar from '../common/Avatar.jsx';
import Icon from '../common/Icon.jsx';
import Loading from '../common/Loading.jsx';
import ErrorMessage from '../common/ErrorMessage.jsx';
import EmptyState from '../common/EmptyState.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import AttendanceCounts from './AttendanceCounts.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { getSession, saveAttendance, ATTENDANCE_STATUSES } from '../../api/attendance.js';
import { formatDateTime, timeAgo, plural } from '../../utils/format.js';

export default function TakeAttendance({ sessionId, onBack, onSaved }) {
  const { t, locale } = useLocale();
  const toast = useToast();
  const { data: session, loading, error, reload, setData } = useApi(() => getSession(sessionId), [sessionId]);
  const [changes, setChanges] = useState({}); // studentId -> new status (null = clear), not saved yet
  const [saving, setSaving] = useState(false);

  if (loading) return <Loading text={t('Loading the attendance list...')} />;
  if (error) {
    // exceptional flow: attendance cannot be recorded while the page fails to load
    return (
      <>
        <button type="button" className="link-button mb-2" onClick={onBack}>
          <Icon name="arrowLeft" size={16} />{' ' + t('Back to sessions')}</button>
        <ErrorMessage error={error} onRetry={reload} title={t('The attendance list could not be loaded')} />
      </>
    );
  }

  const readOnly = !session.canRecord;
  const changedCount = Object.keys(changes).length;
  const statusOf = (student) => (student.studentId in changes ? changes[student.studentId] : student.status);

  // Counts including the unsaved changes, so the summary updates while clicking
  const liveCounts = { present: 0, absent: 0, late: 0, excused: 0, notRecorded: 0 };
  session.students.forEach((student) => {
    const status = statusOf(student);
    if (status) liveCounts[status.toLowerCase()] += 1;
    else liveCounts.notRecorded += 1;
  });

  function setStatus(student, status) {
    setChanges((old) => {
      const current = student.studentId in old ? old[student.studentId] : student.status;
      const wanted = current === status ? null : status; // a second click clears the choice
      const next = { ...old };
      if (wanted === student.status) delete next[student.studentId]; // back to the saved value
      else next[student.studentId] = wanted;
      return next;
    });
  }

  function markAllPresent() {
    const next = {};
    session.students.forEach((student) => {
      if (student.status !== 'Present') next[student.studentId] = 'Present';
    });
    setChanges(next);
  }

  async function handleSave() {
    const records = Object.entries(changes).map(([studentId, status]) => ({ studentId: Number(studentId), status }));
    if (records.length === 0) return;
    setSaving(true);
    try {
      const updated = await saveAttendance(sessionId, records);
      setData(updated);
      setChanges({});
      toast.success('Attendance saved');
      onSaved?.();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  }

  const backButton =
    changedCount > 0 ? (
      <ConfirmButton
        onConfirm={onBack}
        className="link-button"
        title={t('Leave without saving?')}
        message={t('Your attendance changes have not been saved yet.')}
        confirmLabel={t('Leave')}
        cancelLabel={t('Stay')}
      >
        <Icon name="arrowLeft" size={16} />{' ' + t('Back to sessions')}</ConfirmButton>
    ) : (
      <button type="button" className="link-button" onClick={onBack}>
        <Icon name="arrowLeft" size={16} />{' ' + t('Back to sessions')}</button>
    );

  return (
    <div className="att-take">
      <div className="att-take-header">
        {backButton}
        <h2>{session.title}</h2>
        <div className="meta">
          <StatusBadge status={session.type} />
          <span>
            <Icon name="clock" size={14} /> {formatDateTime(session.eventDate, locale)}
          </span>
          {session.location && (
            <span>
              <Icon name="mapPin" size={14} /> {session.location}
            </span>
          )}
          <span>{session.groupName}</span>
        </div>
      </div>

      {!session.hasStarted && (
        <div className="alert alert-info mb-2">
          <Icon name="info" size={18} />{' ' + t('Attendance can only be recorded for meetings that have started.')}</div>
      )}
      {session.hasStarted && readOnly && (
        <div className="alert alert-info mb-2">
          <Icon name="info" size={18} />{' ' + t('Only the group\'s supervisor can record attendance for this session.')}</div>
      )}

      <Card
        title={t('Students')}
        subtitle={readOnly ? undefined : t('Choose a status for each student, then save.')}
        icon="users"
        actions={
          !readOnly &&
          session.students.length > 0 && (
            <button type="button" className="btn btn-secondary btn-small" onClick={markAllPresent} disabled={saving}>
              <Icon name="check" size={16} />{' ' + t('Mark all present')}</button>
          )
        }
        flush
      >
        {session.students.length === 0 ? (
          <EmptyState compact icon="users" title={t('This group has no students yet')} />
        ) : (
          <ul className="att-students">
            {session.students.map((student) => {
              const current = statusOf(student);
              const changed = student.studentId in changes;
              return (
                <li key={student.studentId} className={changed ? 'att-student att-student-changed' : 'att-student'}>
                  <Avatar name={student.name} />
                  <div className="att-student-text">
                    <strong>{student.name}</strong>
                    <span className="meta">
                      {changed ? (
                        <span className="text-warning">{t('Not saved yet')}</span>
                      ) : student.recordedAt ? (
                        <span>{t('Recorded') + ' '}{timeAgo(student.recordedAt, locale)}
                          {student.recordedBy ? t('by {value1}', { value1: student.recordedBy }) : ''}
                        </span>
                      ) : (
                        <span>{t('Not recorded')}</span>
                      )}
                    </span>
                  </div>
                  <div className="att-status-group" role="group" aria-label={t('Attendance of {value1}', { value1: student.name })}>
                    {ATTENDANCE_STATUSES.map((status) => {
                      const active = current === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          className={`att-status att-status-${status.toLowerCase()}${active ? ' active' : ''}`}
                          aria-pressed={active}
                          disabled={readOnly || saving}
                          onClick={() => setStatus(student, status)}
                        >
                          {t(status)}
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="att-take-footer">
          <AttendanceCounts counts={liveCounts} />
          {!readOnly && (
            <div className="att-take-actions">
              {changedCount > 0 && <span className="small text-warning">{plural(changedCount, 'unsaved change')}</span>}
              {changedCount > 0 && (
                <button type="button" className="btn btn-ghost btn-small" onClick={() => setChanges({})} disabled={saving}>{t('Undo changes')}</button>
              )}
              <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving || changedCount === 0}>
                <Icon name="check" size={18} /> {saving ? t('Saving...') : t('Save attendance')}
              </button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
