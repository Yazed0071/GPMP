import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Modal from '../common/Modal.jsx';
import FormField from '../common/FormField.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { updateExaminerFeedback, updateSupervisorFeedback } from '../../api/proposals.js';
import { emailPayload, emailResultMessage } from '../../utils/emailOptions.js';

function ProposalFeedbackForm({ proposal, onClose, onSaved }) {
  const { t } = useLocale();
  const toast = useToast();
  const isExaminer = proposal.feedbackStage === 'examiner';
  const examinerFeedback = proposal.examiners ? proposal.ownExaminerFeedback : proposal.examinerFeedback;
  const [feedback, setFeedback] = useState(
    (isExaminer ? examinerFeedback : proposal.supervisorFeedback) || ''
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState('none');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!feedback.trim()) {
      setError('Please enter your feedback');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const save = isExaminer ? updateExaminerFeedback : updateSupervisorFeedback;
      const saved = await save(proposal.id, feedback.trim(), emailPayload(email));
      toast.success('Feedback updated. The students were notified.');
      const emailResult = emailResultMessage(saved.emailAnnouncement);
      if (emailResult) toast.info(emailResult);
      setEmail('none');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <p className="muted mb-0">
        {proposal.project.title} · {proposal.group.name}
      </p>
      <FormField
        id="edit-feedback"
        label={isExaminer ? t('Examiner feedback') : t('Supervisor feedback')}
        as="textarea"
        rows={6}
        required
        maxLength={5000}
        value={feedback}
        error={error}
        hint={t('The students see this feedback on their project page.')}
        onChange={(event) => setFeedback(event.target.value)}
      />
      <EmailOptions role={isExaminer ? 'Examiner' : 'Supervisor'} value={email} onChange={setEmail}
        disabled={saving} idPrefix="proposal-feedback-email" staffHint="Sends an email to the group’s students." />
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>{t('Cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? t('Saving...') : t('Save feedback')}
        </button>
      </div>
    </form>
  );
}

export default function EditFeedbackModal({ proposal, onClose, onSaved }) {
  const { t } = useLocale();
  return (
    <Modal open={Boolean(proposal)} onClose={onClose} title={t('Edit feedback')} closeOnBackdrop={false}>
      {proposal && <ProposalFeedbackForm proposal={proposal} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}
