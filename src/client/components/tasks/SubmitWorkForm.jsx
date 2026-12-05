import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import FileDrop from '../common/FileDrop.jsx';
import FormField from '../common/FormField.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import Icon from '../common/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { createSubmission } from '../../api/submissions.js';
import { MAX_FILES_PER_UPLOAD, MAX_FILE_MB } from '../../utils/files.js';
import { isOverdue } from '../../utils/format.js';
import { isWebLink } from '../../utils/validation.js';
import { useSavedDraft } from '../../hooks/useSavedDraft.js';
import { downloadDraftFile } from '../../api/drafts.js';
import { emailPayload, emailResultMessage } from '../../utils/emailOptions.js';

export default function SubmitWorkForm({ task, onSubmitted }) {
  const { t } = useLocale();
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [sourceError, setSourceError] = useState('');
  const [saving, setSaving] = useState(false);
  const [emailChoice, setEmailChoice] = useState('none');
  const [savedFiles, setSavedFiles] = useState([]);
  const draft = useSavedDraft('submission', task.id, (data, saved) => {
    setSource(data?.source || '');
    setNotes(data?.notes || '');
    setSavedFiles(saved?.files || []);
    setFiles([]);
  });

  async function saveForLater() {
    setSaving(true);
    setError('');
    try {
      const saved = await draft.save({ source, notes }, files, savedFiles.map((file) => file.id));
      setSavedFiles(saved.files || []);
      setFiles([]);
      setEmailChoice('none');
      toast.success('Submission draft and attachments saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function discardDraft() {
    setSaving(true);
    try {
      await draft.discard();
      setFiles([]);
      setSavedFiles([]);
      setSource('');
      setNotes('');
      setEmailChoice('none');
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function addFiles(newFiles) {
    // Skip files that are already in the list (same name and size)
    const fresh = newFiles.filter((file) => !files.some((old) => old.name === file.name && old.size === file.size));
    const all = [...files, ...fresh];
    // Keep at most 5 files in total, and say so when some were left out
    setFiles(all.slice(0, MAX_FILES_PER_UPLOAD - savedFiles.length));
    setError(
      all.length + savedFiles.length > MAX_FILES_PER_UPLOAD
        ? `You can attach up to ${MAX_FILES_PER_UPLOAD} files. The extra files were not added.`
        : ''
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSourceError('');

    // Same checks as the backend
    if (files.length + savedFiles.length === 0 && !source.trim()) {
      setError('Please attach a file or add a link.');
      return;
    }
    if (source.trim() && !isWebLink(source)) {
      setSourceError('The link must start with http:// or https://');
      return;
    }

    setSaving(true);
    try {
      const saved = await createSubmission({ taskId: task.id, files, source, notes, ...draft.publishFields,
        retainFileIds: savedFiles.map((file) => file.id), ...emailPayload(emailChoice) });
      draft.published();
      setSavedFiles([]);
      toast.success('Your work was submitted. Your supervisor has been notified.');
      setFiles([]);
      setSource('');
      setNotes('');
      setEmailChoice('none');
      const emailMessage = emailResultMessage(saved.emailAnnouncement);
      if (emailMessage) toast.info(emailMessage);
      onSubmitted?.();
    } catch (err) {
      // A connection problem gives "Cannot reach the server... try again".
      // The chosen files stay in the form, so the student can simply press Submit again.
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {isOverdue(task.dueDate) && (
        <div className="alert alert-warning">{t('The due date has passed. You can still submit, but your submission will be marked as late.')}</div>
      )}
      {error && <div className="alert alert-error">{t(error)}</div>}
      {draft.error && <div className="alert alert-error">{t('Could not load your draft:') + ' '}{t(draft.error)}{' '}
        <button type="button" className="link-button" onClick={draft.retry}>{t('Retry')}</button></div>}
      {draft.loading && <p role="status">{t('Loading saved draft...')}</p>}
      <fieldset className="draft-fields" disabled={saving || draft.loading || Boolean(draft.error)}>
      {draft.draft && (
        <div className="alert alert-info">{t('Your submission has a saved draft.')}{' '}
          <button type="button" className="link-button" onClick={discardDraft}>{t('Discard draft')}</button>
        </div>
      )}
      {savedFiles.length > 0 && (
        <ul aria-label={t('Saved draft attachments')}>
          {savedFiles.map((file) => (
            <li key={file.id}>
              <button type="button" className="link-button" onClick={() =>
                downloadDraftFile(task.id, file).catch((err) => setError(err.message))}>{file.fileName}</button>{' '}
              <button type="button" className="link-button" onClick={() =>
                setSavedFiles((old) => old.filter((item) => item.id !== file.id))}>{t('Remove')}</button>
            </li>
          ))}
        </ul>
      )}

      <FileDrop
        id="submission-files"
        label={t('Files')}
        multiple
        files={files}
        onFiles={addFiles}
        onRemove={(index) => setFiles((old) => old.filter((_, n) => n !== index))}
        disabled={saving}
        hint={t('Up to {value1} files - PDF, Word, PowerPoint, Excel, text, images or ZIP, {value2} MB each', { value1: MAX_FILES_PER_UPLOAD, value2: MAX_FILE_MB })}
      />

      <FormField
        id="submission-source"
        label={t('Link (optional)')}
        type="url"
        placeholder="https://github.com/your-team/project"
        hint={t('For example a GitHub repository, Figma file or Google Drive folder.')}
        value={source}
        onChange={(e) => {
          setSource(e.target.value);
          setSourceError('');
        }}
        error={sourceError}
        disabled={saving}
      />

      <FormField
        id="submission-notes"
        label={t('Notes for your supervisor (optional)')}
        as="textarea"
        rows={3}
        placeholder={t('What did you change? Anything the supervisor should know?')}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        disabled={saving}
      />

      <EmailOptions role="Student" value={emailChoice} onChange={setEmailChoice} disabled={saving}
        idPrefix="submission-email" />

      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={saveForLater}>{t('Save draft')}</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Icon name="send" size={16} />
          {saving ? t('Submitting...') : t('Submit work')}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
