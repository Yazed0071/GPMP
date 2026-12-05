import { useLocale } from '../../context/LocaleContext.jsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from '../common/Icon.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import { MAX_MESSAGE_LENGTH } from './chatUtils.js';
import { CHAT_IMAGE_TYPES, clipboardImages, isChatImageFile } from './chatImageFiles.js';

const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const FILE_TYPES = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.zip,.rar,.png,.jpg,.jpeg,.gif,.webp';

function DraftImage({ file }) {
  const { t } = useLocale();
  const [src, setSrc] = useState(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src && <img className="chat-composer-thumbnail" src={src} alt={t('Preview of {value1}', { value1: file.name })} />;
}

export default function MessageComposer({ onSend, role, channel, placeholder = 'Type a message...', disabled = false }) {
  const { t } = useLocale();
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [sending, setSending] = useState(false);
  const [email, setEmail] = useState('none');
  const textareaRef = useRef(null);
  const fileInput = useRef(null);
  const imageInput = useRef(null);

  // Grow the box to fit the text (max 140px, then it scrolls)
  useLayoutEffect(() => {
    const box = textareaRef.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
  }, [text]);

  async function submit() {
    const value = text.trim();
    if ((!value && !files.length) || sending || disabled) return;
    setSending(true);
    try {
      await onSend(value, files, email);
      setText('');
      setFiles([]);
      setFileError('');
      setEmail('none');
    } catch {
      // Keep the message and files when sending fails.
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }

  function addFiles(selected) {
    if (!selected.length || disabled || sending) return;
    if (files.length + selected.length > MAX_ATTACHMENTS) {
      setFileError(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
      return;
    }
    if (selected.some((file) => !file.size || file.size > MAX_ATTACHMENT_BYTES)) {
      setFileError('Choose non-empty files up to 20 MB each.');
      return;
    }
    setFiles([...files, ...selected]);
    setFileError('');
  }

  function handlePick(event) {
    const selected = Array.from(event.target.files);
    event.target.value = '';
    addFiles(selected);
  }

  function handlePaste(event) {
    if (disabled || sending) return;
    const images = clipboardImages(event.clipboardData);
    if (!images.length) return;
    if (!event.clipboardData.getData('text/plain')) event.preventDefault();
    addFiles(images);
  }

  function handleKeyDown(event) {
    // isComposing: do not send while typing with an input method (e.g. Arabic/Asian keyboards)
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  const nearLimit = text.length > MAX_MESSAGE_LENGTH - 200;

  return (
    <form
      className="chat-composer"
      onPaste={handlePaste}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input type="file" ref={fileInput} accept={FILE_TYPES} multiple hidden onChange={handlePick} />
      <input type="file" ref={imageInput} accept={CHAT_IMAGE_TYPES} multiple hidden onChange={handlePick} />
      <div className="chat-compose-pickers">
        <button type="button" className="btn btn-ghost btn-icon chat-attach" disabled={disabled || sending}
          aria-label={t('Attach files')} title={t('Attach files (up to 20 MB each)')} onClick={() => fileInput.current?.click()}>
          <Icon name="paperclip" size={18} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon chat-attach" disabled={disabled || sending}
          aria-label={t('Choose images')} title={t('Choose images (up to 20 MB each)')} onClick={() => imageInput.current?.click()}>
          <Icon name="image" size={18} />
        </button>
      </div>
      <div className="chat-composer-box">
        {files.length > 0 && (
          <ul className="chat-composer-files" aria-label={t('Selected attachments')}>
            {files.map((file, index) => (
              <li key={`${file.name}-${file.lastModified}-${index}`} title={file.name}>
                {isChatImageFile(file) && <DraftImage file={file} />}
                <span>{file.name}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-small"
                  aria-label={t('Remove {value1}', { value1: file.name })}
                  disabled={disabled || sending}
                  onClick={() => {
                    setFiles(files.filter((_, fileIndex) => fileIndex !== index));
                    setFileError('');
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {fileError && <small className="chat-composer-error" role="alert">{fileError}</small>}
        <label htmlFor="chat-message" className="sr-only">{t('Message')}</label>
        <textarea
          id="chat-message"
          ref={textareaRef}
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          maxLength={MAX_MESSAGE_LENGTH}
          readOnly={sending}
          disabled={disabled}
        />
        {nearLimit && (
          <span className="chat-composer-count">
            {text.length}/{MAX_MESSAGE_LENGTH}
          </span>
        )}
      </div>
      <button
        type="submit"
        className="btn btn-primary btn-icon chat-send"
        disabled={disabled || sending || (!text.trim() && !files.length)}
        aria-label={sending ? t('Sending message') : t('Send message')}
        title={t('Send (Enter)')}
      >
        {sending ? <span className="spinner spinner-small" aria-hidden="true" /> : <Icon name="send" size={18} />}
      </button>
      <div className="chat-composer-email">
        <EmailOptions role={role} value={email} onChange={setEmail} disabled={disabled || sending}
          idPrefix="chat-message-email" staffHint="Emails this chat’s active members."
          allowSupervisorAudience={channel !== 'Students'} />
      </div>
    </form>
  );
}
