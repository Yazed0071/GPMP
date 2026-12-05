import { useLocale } from '../context/LocaleContext.jsx';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageHeader from '../components/common/PageHeader.jsx';
import Card from '../components/common/Card.jsx';
import GroupSelect from '../components/common/GroupSelect.jsx';
import Tabs from '../components/common/Tabs.jsx';
import Loading from '../components/common/Loading.jsx';
import ErrorMessage from '../components/common/ErrorMessage.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import Icon from '../components/common/Icon.jsx';
import SessionList from '../components/attendance/SessionList.jsx';
import TakeAttendance from '../components/attendance/TakeAttendance.jsx';
import AttendanceSummary from '../components/attendance/AttendanceSummary.jsx';
import MyAttendance from '../components/attendance/MyAttendance.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { useMyGroups } from '../hooks/useMyGroups.js';
import { useGroupParam } from '../hooks/useGroupParam.js';
import { getSessions, getAttendanceSummary } from '../api/attendance.js';
import { isStudent } from '../config/roles.js';
import '../styles/attendance.css';

const TABS = [
  { value: 'sessions', label: 'Sessions', icon: 'calendar' },
  { value: 'summary', label: 'Summary', icon: 'trendingUp' },
];

// Supervisors and administrators: record and review the attendance of a group
function StaffAttendance() {
  const { t } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const [groupId] = useGroupParam();
  const { groups, loading: groupsLoading, error: groupsError, reload: reloadGroups } = useMyGroups();
  const [tab, setTab] = useState('sessions');

  // The opened session is kept in the address (?session=8) so the browser's Back button works
  const sessionId = Number(searchParams.get('session')) || null;

  const sessionsData = useApi(() => (groupId ? getSessions(groupId) : Promise.resolve([])), [groupId]);
  const summaryData = useApi(
    () => (groupId && tab === 'summary' ? getAttendanceSummary(groupId) : Promise.resolve([])),
    [groupId, tab]
  );

  // Changing the group also closes an opened session (one update, so both changes are kept)
  function handleGroupChange(newGroupId) {
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        if (newGroupId) next.set('groupId', String(newGroupId));
        else next.delete('groupId');
        next.delete('session');
        return next;
      },
      { replace: true }
    );
  }

  function openSession(session) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.set('session', String(session.id));
      return next;
    });
  }

  function closeSession() {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete('session');
      return next;
    });
  }

  if (groupsLoading) return <Loading text={t('Loading your groups...')} />;
  if (groupsError) return <ErrorMessage error={groupsError} onRetry={reloadGroups} />;
  if (groups.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="users"
          title={t('No groups yet')}
          message={t('Attendance is recorded for the meetings of the groups you supervise.')}
        />
      </Card>
    );
  }

  // One session opened: the "take attendance" view
  if (sessionId) {
    return (
      <TakeAttendance key={sessionId} sessionId={sessionId} onBack={closeSession} onSaved={sessionsData.reload} />
    );
  }

  return (
    <>
      <div className="att-toolbar">
        <GroupSelect id="attendance-group" value={groupId} onChange={handleGroupChange} />
        <Tabs tabs={TABS} active={tab} onChange={setTab} ariaLabel="Attendance views" />
      </div>

      {tab === 'sessions' &&
        (sessionsData.loading ? (
          <Loading text={t('Loading sessions...')} />
        ) : sessionsData.error ? (
          // exceptional flow: attendance cannot be recorded until the list loads
          <ErrorMessage error={sessionsData.error} onRetry={sessionsData.reload} title={t('The attendance page could not be loaded')} />
        ) : (
          <SessionList sessions={sessionsData.data} groupId={groupId} onOpen={openSession} />
        ))}

      {tab === 'summary' && (
        <Card title={t('Attendance summary')} subtitle={t('Sessions that have started')} icon="trendingUp" iconColor="green" flush>
          {summaryData.loading ? (
            <Loading text={t('Loading the summary...')} />
          ) : summaryData.error ? (
            <div className="att-card-padding">
              <ErrorMessage error={summaryData.error} onRetry={summaryData.reload} />
            </div>
          ) : (
            <AttendanceSummary rows={summaryData.data} />
          )}
        </Card>
      )}
    </>
  );
}

export default function AttendancePage() {
  const { t } = useLocale();
  const { user } = useAuth();
  const [groupId] = useGroupParam();
  const studentView = isStudent(user.role);

  return (
    <>
      <PageHeader
        title={studentView ? t('My Attendance') : t('Attendance')}
        subtitle={
          studentView
            ? t('Your attendance at group meetings and presentations.')
            : t('Record who attended each meeting and presentation, and follow attendance rates.')
        }
        actions={
          !studentView && (
            <Link className="btn btn-secondary" to={groupId ? `/calendar?groupId=${groupId}` : '/calendar'}>
              <Icon name="calendar" size={18} />{' ' + t('Schedule a meeting')}</Link>
          )
        }
      />
      {studentView ? <MyAttendance /> : <StaffAttendance />}
    </>
  );
}
