import { useEffect, useState } from 'react';
import { downloadChatAttachment, previewChatAttachment } from '../../api/chat.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatFileSize } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';

export default function ChatAttachment({ attachment }) {
  const { id, fileName, fileSize, mimeType } = attachment;
  const toast = useToast();
  const isImage = mimeType.startsWith('image/');
  const [showPreview, setShowPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!showPreview) return;
    let active = true;
    let url;
    previewChatAttachment(id).then((blob) => {
      if (!active) return;
      if (blob.type !== mimeType) throw new Error('The image preview could not be loaded.');
      url = URL.createObjectURL(blob);
      setPreviewUrl(url);
    }).catch((err) => {
      if (!active) return;
      setShowPreview(false);
      toast.error(err);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, mimeType, showPreview, toast]);

  async function download() {
    setDownloading(true);
    try {
      await downloadChatAttachment(attachment);
    } catch (err) {
      toast.error(err);
    } finally {
      setDownloading(false);
    }
  }

  function togglePreview() {
    setPreviewUrl(null);
    setShowPreview(!showPreview);
  }

  return (
    <li className="chat-attachment">
      <div className="chat-attachment-actions">
        <button type="button" className="chat-attachment-download" disabled={downloading} onClick={download}
          title={`Download ${fileName}`} aria-label={`Download ${fileName}`}>
          <Icon name="download" size={16} />
          <span>{fileName}</span>
          <small>{formatFileSize(fileSize)}</small>
        </button>
        {isImage && (
          <button type="button" className="chat-attachment-preview" onClick={togglePreview}
            aria-expanded={showPreview} aria-label={`${showPreview ? 'Hide' : 'Preview'} ${fileName}`}>
            {showPreview ? 'Hide' : 'Preview'}
          </button>
        )}
      </div>
      {showPreview && (previewUrl ? (
        <img src={previewUrl} alt={fileName} onError={() => {
          togglePreview();
          toast.error('The image preview could not be loaded.');
        }} />
      ) : <small role="status">Loading preview…</small>)}
    </li>
  );
}
