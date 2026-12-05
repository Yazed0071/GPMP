import { useLocale } from '../../context/LocaleContext.jsx';
import { useId, useState } from 'react';
import FormField from '../common/FormField.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import Icon from '../common/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import AiNote from '../common/AiNote.jsx';
import { createFeedback, updateFeedback } from '../../api/feedback.js';
import { draftFeedback } from '../../api/ai.js';
import { emailPayload, emailResultMessage } from '../../utils/emailOptions.js';

const DECISIONS = [
  { value: 'Approved', icon: 'check', hint: 'The task will be marked as completed.', className: 'task-decision-approved' },
  { value: 'Needs Revision', icon: 'edit', hint: 'The task goes back to “In Progress”.', className: 'task-decision-revision' },
];

export default function FeedbackForm({ submissionId, feedback, onSaved, onCancel }) {
  const { t } = useLocale();
  const { user } = useAuth();
  const toast = useToast();
  const idPrefix = useId(); // unique ids, because several forms can be on one page
  const [decision, setDecision] = useState(feedback?.decision || '');
  const [strengths, setStrengths] = useState(feedback?.strengths || '');
  const [improvements, setImprovements] = useState(feedback?.improvements || '');
  const [comments, setComments] = useState(feedback?.comments || '');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [emailChoice, setEmailChoice] = useState('none');
  const [drafting, setDrafting] = useState(false);
  const [draftInfo, setDraftInfo] = useState(null); // { source, filesRead, filesTotal } of the last AI draft

  // Puts back what the supervisor had before the draft
  function undoDraft() {
    const { before } = draftInfo;
    setDecision(before.decision);
    setStrengths(before.strengths);
    setImprovements(before.improvements);
    setComments(before.comments);
    setDraftInfo(null);
  }

  // Fills the form with a first draft. Nothing is sent until the supervisor presses Send.
  async function handleDraft() {
    const before = { decision, strengths, improvements, comments }; // kept for "Undo"
    setDrafting(true);
    setFormError('');
    try {
      const draft = await draftFeedback(submissionId);
      if (draft.decision) setDecision(draft.decision);
      setStrengths(draft.strengths || '');
      setImprovements(draft.improvements || '');
      setComments(draft.comments || '');
      setErrors({});
      setDraftInfo({ source: draft.source, filesRead: draft.filesRead, filesTotal: draft.filesTotal, decision: draft.decision, before });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setDrafting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    // exceptional flow: empty feedback is not accepted
    const found = {};
    if (!decision) found.decision = 'Please choose a decision.';
    if (!comments.trim()) found.comments = 'Please enter your feedback comments.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const data = { decision, strengths, improvements, comments, ...emailPayload(emailChoice) };
    setSaving(true);
    try {
      const saved = feedback ? await updateFeedback(feedback.id, data) : await createFeedback({ ...data, submissionId });
      setEmailChoice('none');
      toast.success(feedback ? 'Feedback updated' : 'Feedback sent to the students');
      const emailMessage = emailResultMessage(saved.emailAnnouncement);
      if (emailMessage) toast.info(emailMessage);
      onSaved?.(saved);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form task-feedback-form" onSubmit={handleSubmit} noValidate>
      {formError && <div className="alert alert-error">{t(formError)}</div>}

      <div className="task-feedback-ai">
        <button type="button" className="btn btn-secondary btn-small ai-button" onClick={handleDraft} disabled={drafting || saving}>
          <Icon name="sparkles" size={15} />
          {drafting ? t('Reading the submission…') : t('Draft with AI')}
        </button>
        {draftInfo ? (
          <AiNote source={draftInfo.source}>
            {draftInfo.filesTotal > 0 &&
              t('It could read {value1} of {value2} attached file{value3}.', { value1: draftInfo.filesRead, value2: draftInfo.filesTotal, value3: draftInfo.filesTotal === 1 ? '' : 's' })}
            {!draftInfo.decision && t('Choose the decision yourself.')}{' '}
            <button type="button" className="link-button" onClick={undoDraft}>{t('Undo')}</button>
          </AiNote>
        ) : (
          <span className="muted small">{t('Get a first draft from the task, the submission and earlier feedback.')}</span>
        )}
      </div>

      <fieldset className="task-fieldset">
        <legend>{t('Decision') + ' '}<span className="required" aria-hidden="true">*</span>
        </legend>
        <div className="task-decision">
          {DECISIONS.map((option) => {
            const selected = decision === option.value;
            return (
              <label
                key={option.value}
                className={`task-decision-option ${option.className}${selected ? ' selected' : ''}`}
              >
                <input
                  type="radio"
                  name={`${idPrefix}-decision`}
                  value={option.value}
                  checked={selected}
                  onChange={() => {
                    setDecision(option.value);
                    setErrors((old) => ({ ...old, decision: undefined }));
                  }}
                />
                <span>
                  <strong>
                    <Icon name={option.icon} size={16} /> {option.value}
                  </strong>
                  <small>{option.hint}</small>
                </span>
              </label>
            );
          })}
        </div>
        {errors.decision && <p className="field-error">{t(errors.decision)}</p>}
      </fieldset>

      <div className="form-row">
        <FormField
          id={`${idPrefix}-strengths`}
          label={t('Strengths')}
          as="textarea"
          rows={3}
          placeholder={t('What was done well?')}
          value={strengths}
          onChange={(e) => setStrengths(e.target.value)}
        />
        <FormField
          id={`${idPrefix}-improvements`}
          label={t('Improvements')}
          as="textarea"
          rows={3}
          placeholder={t('What should be improved?')}
          value={improvements}
          onChange={(e) => setImprovements(e.target.value)}
        />
      </div>

      <FormField
        id={`${idPrefix}-comments`}
        label={t('Comments')}
        required
        as="textarea"
        rows={4}
        placeholder={t('Your overall feedback for the students')}
        value={comments}
        onChange={(e) => {
          setComments(e.target.value);
          setErrors((old) => ({ ...old, comments: undefined }));
        }}
        error={errors.comments}
      />

      <EmailOptions role={user?.role} value={emailChoice} onChange={setEmailChoice} disabled={saving}
        idPrefix={`${idPrefix}-email`} staffHint="Emails the students in this group." />

      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>{t('Cancel')}</button>
        )}
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Icon name="send" size={16} />
          {saving ? t('Saving...') : feedback ? t('Save feedback') : t('Send feedback')}
        </button>
      </div>
    </form>
  );
}
