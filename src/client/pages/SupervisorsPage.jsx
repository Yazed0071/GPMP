import { useLocale } from '../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import PageHeader from '../components/common/PageHeader.jsx';
import Card from '../components/common/Card.jsx';
import Loading from '../components/common/Loading.jsx';
import ErrorMessage from '../components/common/ErrorMessage.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import Icon from '../components/common/Icon.jsx';
import SupervisorCard from '../components/project/SupervisorCard.jsx';
import SupervisorRequestsPanel from '../components/project/SupervisorRequestsPanel.jsx';
import SupervisorRow from '../components/project/SupervisorRow.jsx';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { getMySupervisorChoice, getSupervisors, requestSupervisor } from '../api/supervisors.js';
import '../styles/project.css';

async function loadStudentData() {
  const [choice, supervisors] = await Promise.all([getMySupervisorChoice(), getSupervisors()]);
  return { choice, supervisors };
}

function sortForStudent(supervisors) {
  const rank = (s) => (s.isCurrent ? 0 : s.isRequested ? 1 : s.canBeChosen ? 2 : 3);
  return [...supervisors].sort((a, b) => rank(a) - rank(b));
}

function StudentSupervisors() {
  const { t } = useLocale();
  const toast = useToast();
  const { data, loading, error, reload } = useApi(loadStudentData, []);

  async function handleRequest(supervisor) {
    const result = await requestSupervisor(supervisor.id);
    toast.success(result.message);
    await reload();
  }

  let content;
  if (loading) content = <Loading text={t('Loading supervisors...')} />;
  else if (error) content = <ErrorMessage error={error} onRetry={reload} />;
  else if (!data.choice.groupId) {
    content = (
      <Card>
        <EmptyState icon="users" title={t('You are not in a group yet')} message={data.choice.message} />
      </Card>
    );
  } else {
    const { choice, supervisors } = data;
    const { allocation, request } = choice;
    const canRequest = choice.canChange && allocation.requestsOpen && !choice.supervisorId;
    const requestStatus = request?.status;

    content = (
      <>
        <div className="alert alert-info mb-2">
          <Icon name={choice.supervisorId ? 'lock' : 'info'} size={18} />
          <span>
            {choice.supervisorId ? (
              choice.message
            ) : (
              <>
                <strong>{allocation.semesterName}</strong>{' ' + t('· Requests') + ' '}{allocation.requestsOpen ? t('open') : t('closed')}.{' '}
                {requestStatus === 'Pending' && <>{t('Your request for') + ' '}<strong>{request.supervisorName}</strong>{' ' + t('is pending review.')}</>}
                {requestStatus === 'Rejected' && <>{t('Your request for') + ' '}<strong>{request.supervisorName}</strong>{' ' + t('was rejected.')}</>}
                {!request && canRequest && t('Submit a request for your group. The administrator assigns your supervisor after review.')}
              </>
            )}
          </span>
        </div>

        {canRequest && supervisors.length > 0 && !supervisors.some((supervisor) => supervisor.canBeChosen) && requestStatus !== 'Pending' && (
          <div className="alert alert-warning mb-2">
            <Icon name="alert" size={18} />
            <span>{t('No supervisors are accepting requests at the moment.')}</span>
          </div>
        )}

        {supervisors.length === 0 ? (
          <Card>
            <EmptyState icon="supervisor" title={t('No supervisors are available at the moment.')} />
          </Card>
        ) : (
          <div className="grid">
            {sortForStudent(supervisors).map((supervisor) => (
              <SupervisorCard
                key={supervisor.id}
                supervisor={supervisor}
                canRequest={canRequest}
                replacesRequest={requestStatus === 'Pending'}
                onRequest={() => handleRequest(supervisor)}
              />
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('Supervisor Requests')}
        subtitle={t('Request a supervisor for your group and track the administrator’s decision.')}
        actions={
          <Link to="/project" className="btn btn-secondary">
            <Icon name="project" size={16} />{' ' + t('My Project')}</Link>
        }
      />
      {content}
    </>
  );
}

function AdminSupervisors() {
  const { t } = useLocale();
  const { data: supervisors, loading, error, reload, setData } = useApi(getSupervisors, []);

  // Replace the saved row in the list without reloading everything
  function handleSaved(updated) {
    setData((list) => list.map((s) => (s.id === updated.id ? updated : s)));
  }

  let content;
  if (loading) content = <Loading text={t('Loading supervisors...')} />;
  else if (error) content = <ErrorMessage error={error} onRetry={reload} />;
  else if (supervisors.length === 0) {
    content = (
      <Card>
        <EmptyState
          icon="supervisor"
          title={t('No supervisors yet')}
          message={t('Create supervisor accounts on the Users page first.')}
          action={
            <Link to="/users" className="btn btn-primary">{t('Go to Users')}</Link>
          }
        />
      </Card>
    );
  } else {
    content = (
      <Card title={t('Supervisor availability')} flush>
        <div className="table-wrap">
          <table className="table proj-sup-table">
            <thead>
              <tr>
                <th scope="col">{t('Supervisor')}</th>
                <th scope="col">{t('Department')}</th>
                <th scope="col">{t('Groups')}</th>
                <th scope="col">{t('Max groups')}</th>
                <th scope="col">{t('Availability')}</th>
                <th scope="col" className="actions-cell">
                  <span className="sr-only">{t('Actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {supervisors.map((supervisor) => (
                <SupervisorRow key={supervisor.id} supervisor={supervisor} onSaved={handleSaved} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        title={t('Supervisors')}
        subtitle={t('Review supervisor requests and manage each supervisor’s availability and capacity.')}
      />
      <div className="stack">
        <SupervisorRequestsPanel supervisors={supervisors} onRefreshSupervisors={reload} />
        {content}
      </div>
    </>
  );
}

export default function SupervisorsPage() {
  const { user } = useAuth();
  return user.role === 'Administrator' ? <AdminSupervisors /> : <StudentSupervisors />;
}
