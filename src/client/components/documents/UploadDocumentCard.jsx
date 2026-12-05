import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Card from '../common/Card.jsx';
import FileDrop from '../common/FileDrop.jsx';
import Icon from '../common/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { uploadDocument } from '../../api/files.js';

export default function UploadDocumentCard({ groupId, onUploaded }) {
  const { t } = useLocale();
  const toast = useToast();
  const [files, setFiles] = useState([]); // FileDrop works with a list; here it holds 0 or 1 file
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function handleUpload(event) {
    event.preventDefault();
    if (files.length === 0) {
      setError('Please choose a file to upload.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadDocument(groupId, files[0]);
      toast.success(
        uploaded.version > 1
          ? `${uploaded.fileName} uploaded as version ${uploaded.version}`
          : `${uploaded.fileName} uploaded`
      );
      setFiles([]);
      onUploaded?.(uploaded);
    } catch (err) {
      // exceptional flows: unsupported type or a failed upload -> show the message, keep the
      // chosen file so the user can simply press Upload again
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card title={t('Upload a document')} icon="upload" subtitle={t('Share project files with your group.')}>
      <form className="form" onSubmit={handleUpload} noValidate>
        {error && (
          <div className="alert alert-error" role="alert">
            {t(error)}
          </div>
        )}

        <FileDrop
          id="doc-file-input"
          label={t('File')}
          files={files}
          onFiles={(chosen) => {
            setFiles(chosen.slice(0, 1));
            setError('');
          }}
          onRemove={() => setFiles([])}
          disabled={uploading}
        />

        <p className="field-hint doc-version-hint">
          <Icon name="info" size={14} />{' ' + t('Uploading a file with the same name again saves it as a new version.')}</p>

        <button type="submit" className="btn btn-primary btn-block" disabled={uploading || files.length === 0}>
          {uploading ? (
            <>
              <span className="spinner spinner-small doc-button-spinner" aria-hidden="true" />{' ' + t('Uploading...')}</>
          ) : (
            <>
              <Icon name="upload" size={16} />{' ' + t('Upload')}</>
          )}
        </button>
      </form>
    </Card>
  );
}
