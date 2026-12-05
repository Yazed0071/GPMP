import { useLocale } from '../../context/LocaleContext.jsx';
import { useEffect, useRef, useState } from 'react';
import { downloadChatAttachment, previewChatAttachment } from '../../api/chat.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatFileSize } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';
import { isChatImageMime } from './chatImageFiles.js';

function InlineChatImage({ id, fileName, mimeType }) {
  const { t } = useLocale();
  const holder = useRef(null);
  const [inView, setInView] = useState(false);
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setInView(true);
    });
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    let subscribed = true;
    let url;
    previewChatAttachment(id).then((blob) => {
      if (!subscribed) return;
      if (blob.type !== mimeType) throw new Error('Unexpected image format');
      url = URL.createObjectURL(blob);
      setSrc(url);
    }).catch(() => {
      if (subscribed) setFailed(true);
    });
    return () => {
      subscribed = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, inView, mimeType]);

  return (
    <div className="chat-attachment-image" ref={holder}>
      {failed ? <small>{t('Preview unavailable')}</small> : src ? (
        <img src={src} alt={fileName} decoding="async" onError={() => {
          URL.revokeObjectURL(src);
          setFailed(true);
        }} />
      ) : inView && <span className="sr-only" role="status">{t('Loading image')}</span>}
    </div>
  );
}

export default function ChatAttachment({ attachment }) {
  const { t } = useLocale();
  const { id, fileName, fileSize, mimeType } = attachment;
  const toast = useToast();
  const isImage = isChatImageMime(mimeType);
  const [downloading, setDownloading] = useState(false);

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

  return (
    <li className="chat-attachment">
      {isImage && <InlineChatImage id={id} fileName={fileName} mimeType={mimeType} />}
      <button type="button" className="chat-attachment-download" disabled={downloading} onClick={download}
        title={t('Download {value1}', { value1: fileName })} aria-label={t('Download {value1}', { value1: fileName })}>
        <Icon name="download" size={16} />
        <span className="chat-attachment-details">
          <span className="chat-attachment-name">{fileName}</span>
          <small>{formatFileSize(fileSize)}</small>
        </span>
      </button>
    </li>
  );
}
