import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Modal from '../common/Modal.jsx';
import FormField from '../common/FormField.jsx';
import Loading from '../common/Loading.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import Icon from '../common/Icon.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { reviewProposal } from '../../api/proposals.js';
import { findSimilarProjects } from '../../api/projects.js';
import EmailOptions from '../common/EmailOptions.jsx';
import { emailPayload, emailResultMessage } from '../../utils/emailOptions.js';

// other projects with similar titles, or with the words the reviewer searches for.
// This sits inside the review <form>, so it uses a button (not a nested form) and stops
// Enter from submitting the review.
function SimilarProjects({ projectId }) {
  const { t } = useLocale();
  const [search, setSearch] = useState(''); // what is typed in the box
  const [searchWords, setSearchWords] = useState(''); // what was last searched ('' = title match)
  // Without search words the backend matches the proposal's title; the project itself is left out
  const { data: projects, loading, error } = useApi(
    () => findSimilarProjects({ projectId, q: searchWords }),
    [projectId, searchWords]
  );

  function runSearch() {
    setSearchWords(search.trim());
  }

  let results;
  if (loading) results = <Loading inline text={t('Looking for similar projects...')} />;
  else if (error) results = <p className="muted small">{t('Similar projects could not be loaded.')}</p>;
  else if (projects.length === 0) results = <p className="muted small">{t('No similar projects were found.')}</p>;
  else results = <SimilarList projects={projects} />;

  return (
    <>
      <div className="proj-similar-search">
        <input
          type="search"
          aria-label={t('Search other projects')}
          placeholder={t('Search other projects, e.g. parking sensors')}
          value={search}
          maxLength={200}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault(); // do not submit the review
              runSearch();
            }
          }}
        />
        <button type="button" className="btn btn-secondary" onClick={runSearch}>
          <Icon name="search" size={16} />{' ' + t('Search')}</button>
      </div>
      <p className="field-hint">
        {searchWords
          ? t('Results for "{value1}". Clear the box and press Search to see matches for the title again.', { value1: searchWords })
          : t('Matches for the proposal title. Search words need at least 4 letters.')}
      </p>
      {results}
    </>
  );
}

// The list of similar projects
function SimilarList({ projects }) {
  const { t } = useLocale();
  return (
    <ul className="proj-similar">
      {projects.map((project) => (
        <li key={project.id}>
          <span>
            <strong>{project.title}</strong>
            <span className="meta">
              <span>{project.groupName}</span>
              {project.academicYear && <span>{project.academicYear}</span>}
              <span>{t('Matches:') + ' '}{project.matchedWords.join(', ')}</span>
            </span>
          </span>
          <StatusBadge status={project.status} />
        </li>
      ))}
    </ul>
  );
}

function ReviewForm({ proposal, initialDecision, onClose, onReviewed }) {
  const { t } = useLocale();
  const { user } = useAuth();
  const toast = useToast();
  const isSupervisorStage = proposal.status === 'Pending Supervisor';
  const examinerFeedback = proposal.examiners ? proposal.ownExaminerFeedback : proposal.examinerFeedback;
  const [decision, setDecision] = useState(initialDecision);
  const [feedback, setFeedback] = useState(
    (isSupervisorStage ? proposal.supervisorFeedback : examinerFeedback) || ''
  );
  const [feedbackError, setFeedbackError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState('none');

  const approveResult = isSupervisorStage
    ? 'The proposal moves to the examiner review stage.'
    : 'Your approval is recorded. The project starts when all assigned examiners approve.';

  async function handleSubmit(event) {
    event.preventDefault();
    // exceptional flow: the feedback field may not be empty
    if (!feedback.trim()) {
      setFeedbackError('Please enter your feedback');
      return;
    }
    setFeedbackError('');
    setFormError('');
    setSaving(true);
    try {
      const result = await reviewProposal(proposal.id, decision, feedback.trim(), emailPayload(email));
      if (decision === 'reject') toast.success('Proposal rejected. The students were notified.');
      else if (result.status === 'Pending Examiner') {
        toast.success(isSupervisorStage
          ? 'Supervisor review complete. The proposal is ready for examiner review.'
          : 'Approval recorded. The proposal is waiting for the remaining examiner approvals.');
      } else {
        toast.success('Proposal approved. The project is now in progress.');
      }
      const emailResult = emailResultMessage(result.emailAnnouncement);
      if (emailResult) toast.info(emailResult);
      setEmail('none');
      onReviewed();
    } catch (err) {
      if (err.message === 'Please enter your feedback') setFeedbackError(err.message);
      else setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {formError && <div className="alert alert-error">{t(formError)}</div>}

      <div className="proj-review-summary">
        <h3>{proposal.project.title}</h3>
        <div className="meta mb-1">
          <span>{proposal.group.name}</span>
          <StatusBadge status={proposal.status} />
        </div>
        {proposal.project.description && <p className="proj-proposal-description">{proposal.project.description}</p>}
        {proposal.comments && (
          <p className="proj-feedback">
            <strong>{t('Students\' comments:') + ' '}</strong>
            {proposal.comments}
          </p>
        )}
      </div>

      <section>
        <p className="proj-section-label">{t('Similar projects')}</p>
        <SimilarProjects projectId={proposal.project.id} />
      </section>

      <fieldset className="form-field proj-fieldset">
        <legend className="label mb-1">{t('Decision')}</legend>
        <div className="proj-decision">
          <label className={`proj-decision-option is-approve${decision === 'approve' ? ' is-selected' : ''}`}>
            <input
              type="radio"
              name="decision"
              value="approve"
              checked={decision === 'approve'}
              onChange={() => setDecision('approve')}
            />
            <Icon name="check" size={18} />{' ' + t('Approve')}</label>
          <label className={`proj-decision-option is-reject${decision === 'reject' ? ' is-selected' : ''}`}>
            <input
              type="radio"
              name="decision"
              value="reject"
              checked={decision === 'reject'}
              onChange={() => setDecision('reject')}
            />
            <Icon name="x" size={18} />{' ' + t('Reject')}</label>
        </div>
        <p className="field-hint">
          {decision === 'approve' ? approveResult : t('The students can improve the project and submit a new proposal.')}
        </p>
      </fieldset>

      <FormField
        id="review-feedback"
        label={t('Feedback for the students')}
        as="textarea"
        rows={5}
        required
        maxLength={5000}
        value={feedback}
        error={feedbackError}
        hint={
          decision === 'reject'
            ? t('Explain what must change.')
            : t('Tell the students what is good and what to watch out for.')
        }
        onChange={(event) => setFeedback(event.target.value)}
      />

      <EmailOptions role={user.role} value={email} onChange={setEmail} disabled={saving}
        idPrefix="proposal-review-email" staffHint="Sends an email to the people notified of this decision." />
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>{t('Cancel')}</button>
        <button type="submit" className={decision === 'reject' ? 'btn btn-danger' : 'btn btn-primary'} disabled={saving}>
          {saving ? t('Saving...') : decision === 'reject' ? t('Reject proposal') : t('Approve proposal')}
        </button>
      </div>
    </form>
  );
}

export default function ReviewProposalModal({ proposal, initialDecision = 'approve', onClose, onReviewed }) {
  const { t } = useLocale();
  return (
    <Modal open={Boolean(proposal)} onClose={onClose} title={t('Review proposal')} size="large" closeOnBackdrop={false}>
      {proposal && (
        <ReviewForm proposal={proposal} initialDecision={initialDecision} onClose={onClose} onReviewed={onReviewed} />
      )}
    </Modal>
  );
}
