import { useState } from 'react';
import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import EmptyState from '../common/EmptyState.jsx';
import ErrorMessage from '../common/ErrorMessage.jsx';
import Icon from '../common/Icon.jsx';
import Loading from '../common/Loading.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDate } from '../../utils/format.js';
import {
  approveSupervisorRequest,
  getSupervisorAllocation,
  getSupervisorRequests,
  rejectSupervisorRequest,
  updateSupervisorAllocation,
} from '../../api/supervisors.js';

async function loadRequests() {
  const [allocation, requests] = await Promise.all([getSupervisorAllocation(), getSupervisorRequests()]);
  return { allocation, requests };
}

function RequestPeriod({ allocation, hasPending, onChanged }) {
  const toast = useToast();
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const { requestsOpen, semesterName } = allocation;
  const name = draft ?? semesterName;
  const toggleLabel = requestsOpen ? 'Close requests' : 'Open requests';

  async function save(settings, message) {
    setBusy(true);
    try {
      await updateSupervisorAllocation(settings);
      await onChanged();
      toast.success(message);
    } finally {
      setBusy(false);
    }
  }

  async function saveSemester(event) {
    event.preventDefault();
    try {
      await save({ semesterName: name.trim(), requestsOpen }, 'Semester name saved.');
      setDraft(null);
    } catch (error) {
      toast.error(error);
    }
  }

  return (
    <div className="stack-sm">
      <div className="row row-between">
        <div className="row">
          <strong>{semesterName}</strong>
          <StatusBadge status={requestsOpen ? 'Available' : 'Unavailable'} dot>
            {requestsOpen ? 'Requests open' : 'Requests closed'}
          </StatusBadge>
        </div>
        <ConfirmButton
          className="btn btn-secondary btn-small"
          danger={false}
          disabled={busy}
          title={`${toggleLabel}?`}
          message={requestsOpen
            ? `Close requests for ${semesterName} so you can review and assign supervisors.`
            : `Open requests for ${semesterName} so groups without a supervisor can submit or update a request.`}
          confirmLabel={toggleLabel}
          onConfirm={() => save({ semesterName, requestsOpen: !requestsOpen }, `Requests ${requestsOpen ? 'closed' : 'opened'}.`)}
        >
          {toggleLabel}
        </ConfirmButton>
      </div>
      <form onSubmit={saveSemester} className="stack-sm">
        <label htmlFor="supervisor-request-semester">Semester name</label>
        <div className="row">
          <input
            id="supervisor-request-semester"
            value={name}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={80}
            disabled={busy || hasPending}
            aria-describedby={hasPending ? 'supervisor-request-semester-hint' : undefined}
            required
          />
          <button type="submit" className="btn btn-secondary btn-small" disabled={busy || hasPending || !name.trim() || name.trim() === semesterName}>
            Save semester
          </button>
        </div>
        {hasPending && <p id="supervisor-request-semester-hint" className="field-hint">Resolve pending requests to edit the semester name.</p>}
      </form>
    </div>
  );
}

function approvalBlocked(request, competitors, supervisor, requestsOpen) {
  if (requestsOpen) return 'Close requests to approve.';
  if (supervisor && (!supervisor.isActive || !supervisor.isAvailable)) return 'Supervisor is unavailable.';
  if ((supervisor?.currentGroups ?? request.currentGroups) >= (supervisor?.numberOfGroups ?? request.numberOfGroups)) {
    return 'Supervisor capacity reached.';
  }
  if (competitors.some((candidate) => candidate.missingGpaCount > 0 || candidate.highestGpa == null)) {
    return 'Waiting for GPA details for this supervisor’s requests.';
  }
  if (competitors.some((candidate) => Number(candidate.highestGpa) > Number(request.highestGpa))) {
    return 'Review the higher-ranked request first.';
  }
  return '';
}

function PendingRequests({ pending, supervisors, requestsOpen, onReview }) {
  if (pending.length === 0) return <EmptyState compact icon="supervisor" title="No pending requests" />;

  return (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">Pending supervisor requests</caption>
        <thead>
          <tr>
            <th scope="col">Group</th>
            <th scope="col">Requested supervisor</th>
            <th scope="col">Highest member GPA</th>
            <th scope="col">GPA records</th>
            <th scope="col">Supervisor capacity</th>
            <th scope="col">Decision</th>
          </tr>
        </thead>
        <tbody>
          {pending.map((request) => {
            const supervisor = supervisors?.find((entry) => entry.id === request.supervisorId);
            const competitors = pending.filter((entry) => entry.supervisorId === request.supervisorId);
            const blocked = approvalBlocked(request, competitors, supervisor, requestsOpen);
            return (
              <tr key={request.id}>
                <td><Link to={`/groups/${request.groupId}`}>{request.groupName}</Link></td>
                <td>{request.supervisorName}</td>
                <td>{request.highestGpa == null ? '-' : `${Number(request.highestGpa).toFixed(2)} / 4`}</td>
                <td>
                  {request.missingGpaCount > 0
                    ? `${request.missingGpaCount} of ${request.memberCount} missing`
                    : request.highestGpa == null ? 'No GPA on record' : 'Complete'}
                </td>
                <td>{supervisor?.currentGroups ?? request.currentGroups} / {supervisor?.numberOfGroups ?? request.numberOfGroups}</td>
                <td>
                  <div className="row">
                    <ConfirmButton
                      className="btn btn-primary btn-small"
                      danger={false}
                      disabled={Boolean(blocked)}
                      ariaLabel={`Approve request for ${request.groupName}`}
                      title="Approve supervisor request?"
                      message={`Assign ${request.supervisorName} as the supervisor for ${request.groupName}.`}
                      confirmLabel="Approve and assign"
                      onConfirm={() => onReview(request, approveSupervisorRequest)}
                    >
                      Approve
                    </ConfirmButton>
                    <ConfirmButton
                      className="btn btn-secondary btn-small"
                      ariaLabel={`Reject request for ${request.groupName}`}
                      title="Reject supervisor request?"
                      message={`Reject ${request.groupName}’s request for ${request.supervisorName}.${requestsOpen ? ' The group can submit another request while the period is open.' : ''}`}
                      confirmLabel="Reject request"
                      onConfirm={() => onReview(request, rejectSupervisorRequest)}
                    >
                      Reject
                    </ConfirmButton>
                  </div>
                  {blocked && <p className="meta">{blocked}</p>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function SupervisorRequestsPanel({ supervisors, onRefreshSupervisors }) {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(loadRequests, []);

  function refresh() {
    return Promise.all([reload(), onRefreshSupervisors()]);
  }

  async function review(request, decide) {
    const result = await decide(request.id);
    toast.success(result.message);
    if (decide === approveSupervisorRequest) await refresh();
    else await reload();
  }

  const pending = data?.requests.filter((request) => request.status === 'Pending') ?? [];
  const history = data?.requests.filter((request) => request.status !== 'Pending') ?? [];

  return (
    <Card
      title="Supervisor requests"
      icon="supervisor"
      actions={data && (
        <button type="button" className="btn btn-secondary btn-small" onClick={refresh}>
          <Icon name="refresh" size={16} /> Refresh requests
        </button>
      )}
    >
      {loading ? <Loading text="Loading requests..." /> : error ? <ErrorMessage error={error} onRetry={reload} /> : (
        <div className="stack">
          <p>
            Create semester groups on the <Link to="/groups">Groups page</Link>, then open requests. Close requests before
            reviewing assignments. For each supervisor, approve the pending group with the highest individual member GPA first.
            If groups tie, choose which one to approve.
          </p>
          <RequestPeriod allocation={data.allocation} hasPending={pending.length > 0} onChanged={reload} />
          <PendingRequests pending={pending} supervisors={supervisors} requestsOpen={data.allocation.requestsOpen} onReview={review} />
          {history.length > 0 && (
            <details>
              <summary className="link-text">Request history ({history.length})</summary>
              <ul className="list mt-2">
                {history.map((request) => (
                  <li key={request.id} className="row row-between">
                    <span>
                      <strong>{request.groupName}</strong> · {request.supervisorName}
                      <span className="meta"> · {request.semesterName} · Requested {formatDate(request.requestedAt)}</span>
                    </span>
                    <StatusBadge status={request.status} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </Card>
  );
}
