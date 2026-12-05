import { useLocale } from '../../context/LocaleContext.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import Icon from '../common/Icon.jsx';
import { formatDate, formatDateTime } from '../../utils/format.js';

// How each step state looks: the badge text, a status whose badge color we reuse, and the icon
const STATES = {
  done: { label: 'Approved', badge: 'Approved', icon: 'check' },
  rejected: { label: 'Rejected', badge: 'Rejected', icon: 'x' },
  waiting: { label: 'Waiting for review', badge: 'Pending Supervisor', icon: 'clock' },
  upcoming: { label: 'Not started', badge: 'To Do', icon: 'clock' },
  skipped: { label: 'Not needed', badge: 'Archived', icon: 'more' },
};

function getSupervisorState(proposal) {
  if (proposal.status === 'Pending Supervisor') return 'waiting';
  if (!proposal.supervisorReviewedAt) return 'skipped';
  const rejectedByExaminer = proposal.examiners?.some(({ decision }) => decision === 'reject');
  if (proposal.status === 'Rejected' && !rejectedByExaminer && !proposal.examinerReviewedAt) return 'rejected';
  return 'done';
}

function getExaminerState(status, decision) {
  if (decision === 'approve') return 'done';
  if (decision === 'reject') return 'rejected';
  if (status === 'Pending Examiner') return 'waiting';
  if (status === 'Pending Supervisor') return 'upcoming';
  return 'skipped';
}

function getExaminerReviews(proposal) {
  const examiners = proposal.examiners || [];
  if (proposal.examiners && (!proposal.examinerReviewedAt || examiners.some(({ decision }) => decision))) {
    return examiners;
  }
  if (!proposal.examinerName && !proposal.examinerReviewerName && !proposal.examinerReviewedAt) return examiners;

  const decision = proposal.examinerReviewedAt
    ? (proposal.status === 'Rejected' ? 'reject' : 'approve')
    : null;
  return [{
    id: 'legacy',
    name: stepPerson(proposal.examinerReviewerName, proposal.examinerReviewerRole, proposal.examinerName),
    decision,
    reviewedAt: proposal.examinerReviewedAt,
    feedback: proposal.examinerFeedback,
  }];
}

// The person shown on a step: who actually reviewed it (marked when it was the administrator),
// otherwise the group's current supervisor / examiner (the step is still open)
function stepPerson(reviewerName, reviewerRole, currentName) {
  if (!reviewerName) return currentName;
  return reviewerRole === 'Administrator' ? `${reviewerName} (administrator)` : reviewerName;
}

// One review step (supervisor or examiner)
function ReviewStep({ title, person, state, reviewedAt, feedback }) {
  const { t, locale } = useLocale();
  const look = STATES[state];
  return (
    <li className={`proj-step proj-step-${state}`}>
      <span className="proj-step-dot">
        <Icon name={look.icon} size={14} />
      </span>
      <div className="proj-step-body">
        <div className="proj-step-head">
          <strong>{title}</strong>
          <StatusBadge status={look.badge}>{t(look.label)}</StatusBadge>
        </div>
        <div className="meta">
          <span>{person || t('Not assigned yet')}</span>
          {reviewedAt && <span>{formatDateTime(reviewedAt, locale)}</span>}
        </div>
        {feedback && <p className="proj-feedback">{feedback}</p>}
      </div>
    </li>
  );
}

export default function ProposalTimeline({ proposal }) {
  const { t, locale } = useLocale();
  const examinerReviews = getExaminerReviews(proposal);
  const { examinerApprovalCount, examinerRequiredCount } = proposal;
  const isDecided = proposal.status === 'Approved' || proposal.status === 'Rejected';

  return (
    <>
      <ol className="proj-timeline">
        <li className="proj-step proj-step-submitted">
          <span className="proj-step-dot">
            <Icon name="send" size={14} />
          </span>
          <div className="proj-step-body">
            <div className="proj-step-head">
              <strong>{t('Submitted')}</strong>
            </div>
            <div className="meta">
              <span>{formatDateTime(proposal.submittedAt, locale)}</span>
              {proposal.deadline && <span>{t('Deadline') + ' '}{formatDate(proposal.deadline, locale)}</span>}
            </div>
            {proposal.comments && <p className="proj-step-text">{proposal.comments}</p>}
          </div>
        </li>
        <ReviewStep
          title={t('Supervisor review')}
          person={stepPerson(proposal.supervisorReviewerName, proposal.supervisorReviewerRole, proposal.supervisorName)}
          state={getSupervisorState(proposal)}
          reviewedAt={proposal.supervisorReviewedAt}
          feedback={proposal.supervisorFeedback}
        />
        {examinerReviews.length ? examinerReviews.map((examiner) => (
          <ReviewStep
            key={examiner.id ?? examiner.userId}
            title={t('Examiner review')}
            person={examiner.reviewerName || examiner.name}
            state={getExaminerState(proposal.status, examiner.decision)}
            reviewedAt={examiner.reviewedAt}
            feedback={examiner.feedback}
          />
        )) : (
          <ReviewStep title={t('Examiner review')} state={getExaminerState(proposal.status)} />
        )}
      </ol>
      {examinerRequiredCount > 0 && proposal.status === 'Pending Examiner' && (
        <p className="proj-decided-by">
          {examinerApprovalCount}{' ' + t('of') + ' '}{examinerRequiredCount}{' ' + t('examiner approvals')}</p>
      )}
      {isDecided && proposal.decidedByName && (
        <p className="proj-decided-by">{t('Final decision by') + ' '}<strong>{proposal.decidedByName}</strong>
        </p>
      )}
    </>
  );
}
