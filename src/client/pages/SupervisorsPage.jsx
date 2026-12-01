// SupervisorsPage (FR-5, UC11): students request a supervisor and administrators assign one.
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
  const toast = useToast();
  const { data, loading, error, reload } = useApi(loadStudentData, []);

  async function handleRequest(supervisor) {
    const result = await requestSupervisor(supervisor.id);
    toast.success(result.message);
    await reload();
  }

  let content;
  if (loading) content = <Loading text="Loading supervisors..." />;
  else if (error) content = <ErrorMessage error={error} onRetry={reload} />;
  else if (!data.choice.groupId) {
    content = (
      <Card>
        <EmptyState icon="users" title="You are not in a group yet" message={data.choice.message} />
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
                <strong>{allocation.semesterName}</strong> · Requests {allocation.requestsOpen ? 'open' : 'closed'}.{' '}
                {requestStatus === 'Pending' && <>Your request for <strong>{request.supervisorName}</strong> is pending review.</>}
                {requestStatus === 'Rejected' && <>Your request for <strong>{request.supervisorName}</strong> was rejected.</>}
                {!request && canRequest && 'Submit a request for your group. The administrator assigns your supervisor after review.'}
              </>
            )}
          </span>
        </div>

        {canRequest && supervisors.length > 0 && !supervisors.some((supervisor) => supervisor.canBeChosen) && requestStatus !== 'Pending' && (
          <div className="alert alert-warning mb-2">
            <Icon name="alert" size={18} />
            <span>No supervisors are accepting requests at the moment.</span>
          </div>
        )}

        {supervisors.length === 0 ? (
          <Card>
            <EmptyState icon="supervisor" title="No supervisors are available at the moment." />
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
        title="Supervisor Requests"
        subtitle="Request a supervisor for your group and track the administrator’s decision."
        actions={
          <Link to="/project" className="btn btn-secondary">
            <Icon name="project" size={16} /> My Project
          </Link>
        }
      />
      {content}
    </>
  );
}

function AdminSupervisors() {
  const { data: supervisors, loading, error, reload, setData } = useApi(getSupervisors, []);

  // Replace the saved row in the list without reloading everything
  function handleSaved(updated) {
    setData((list) => list.map((s) => (s.id === updated.id ? updated : s)));
  }

  let content;
  if (loading) content = <Loading text="Loading supervisors..." />;
  else if (error) content = <ErrorMessage error={error} onRetry={reload} />;
  else if (supervisors.length === 0) {
    content = (
      <Card>
        <EmptyState
          icon="supervisor"
          title="No supervisors yet"
          message="Create supervisor accounts on the Users page first."
          action={
            <Link to="/users" className="btn btn-primary">
              Go to Users
            </Link>
          }
        />
      </Card>
    );
  } else {
    content = (
      <Card title="Supervisor availability" flush>
        <div className="table-wrap">
          <table className="table proj-sup-table">
            <thead>
              <tr>
                <th scope="col">Supervisor</th>
                <th scope="col">Department</th>
                <th scope="col">Groups</th>
                <th scope="col">Max groups</th>
                <th scope="col">Availability</th>
                <th scope="col" className="actions-cell">
                  <span className="sr-only">Actions</span>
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
        title="Supervisors"
        subtitle="Review supervisor requests and manage each supervisor’s availability and capacity."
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
