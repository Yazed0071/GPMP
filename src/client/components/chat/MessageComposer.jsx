// MessageComposer: the box at the bottom of a conversation for writing a message.
// Enter sends, Shift+Enter starts a new line. The box grows with the text (up to ~5 lines).
// If sending fails, the text stays in the box so the user can try again (UC6 exceptional flow).
//
// Props:
//   onSend       async function(text, files)  sends the message; throw to keep the draft
//   placeholder  string
//   disabled     boolean
import { useLayoutEffect, useRef, useState } from 'react';
import Icon from '../common/Icon.jsx';
import { MAX_MESSAGE_LENGTH } from './chatUtils.js';

const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const FILE_TYPES = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.zip,.rar,.png,.jpg,.jpeg,.gif,.webp';

export default function MessageComposer({ onSend, placeholder = 'Type a message...', disabled = false }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [sending, setSending] = useState(false);
  const textareaRef = useRef(null);
  const fileInput = useRef(null);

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
      await onSend(value, files);
      setText('');
      setFiles([]);
      setFileError('');
    } catch {
      // Keep the message and files when sending fails.
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }

  function addFiles(event) {
    const selected = Array.from(event.target.files);
    event.target.value = '';
    if (!selected.length) return;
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
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input type="file" ref={fileInput} accept={FILE_TYPES} multiple hidden onChange={addFiles} />
      <button
        type="button"
        className="btn btn-ghost btn-icon chat-attach"
        disabled={disabled || sending}
        aria-label="Attach files or images"
        title="Attach files or images (up to 20 MB each)"
        onClick={() => fileInput.current?.click()}
      >
        <Icon name="paperclip" size={18} />
      </button>
      <div className="chat-composer-box">
        {files.length > 0 && (
          <ul className="chat-composer-files" aria-label="Selected attachments">
            {files.map((file, index) => (
              <li key={`${file.name}-${file.lastModified}-${index}`} title={file.name}>
                <span>{file.name}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-small"
                  aria-label={`Remove ${file.name}`}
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
        <label htmlFor="chat-message" className="sr-only">
          Message
        </label>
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
        aria-label={sending ? 'Sending message' : 'Send message'}
        title="Send (Enter)"
      >
        {sending ? <span className="spinner spinner-small" aria-hidden="true" /> : <Icon name="send" size={18} />}
      </button>
    </form>
  );
}
