import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Avatar from '../common/Avatar.jsx';
import Icon from '../common/Icon.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import EmailOptions from '../common/EmailOptions.jsx';
import { formatTime, formatDateTime } from '../../utils/format.js';
import ChatAttachment from './ChatAttachment.jsx';
import { MAX_MESSAGE_LENGTH } from './chatUtils.js';

function renderText(text) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, index) => {
    if (index % 2 === 1) {
      // Detach trailing punctuation that shouldn't be part of the URL (e.g. "https://example.com.")
      const match = part.match(/^(.*?)([.,;:!?)]*)$/);
      const url = match ? match[1] : part;
      const trailing = match ? match[2] : '';
      return (
        <span key={index}>
          <a href={url} target="_blank" rel="noreferrer">
            {url}
          </a>
          {trailing}
        </span>
      );
    }
    return part;
  });
}

export default function ChatMessage({ message, isOwn, showHeader, onEdit, onDelete }) {
  const { t, locale } = useLocale();
  const { sender, date, text, channel, editedAt, attachments = [] } = message;
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState('none');

  function closeEdit() {
    setDraft(null);
    setEmail('none');
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (saving || (!draft.trim() && !attachments.length)) return;
    setSaving(true);
    try {
      await onEdit(message, draft, email);
      closeEdit();
    } catch {
      // Keep the draft open when saving fails.
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`chat-msg ${isOwn ? 'chat-msg-own' : ''} ${showHeader ? 'chat-msg-first' : ''}`.trim()}>
      {!isOwn && (showHeader ? <Avatar name={sender.name} size="small" /> : <span className="chat-msg-spacer" />)}

      <div className="chat-msg-body">
        {showHeader && (
          <div className="chat-msg-header">
            <span className="chat-msg-name">{isOwn ? t('You') : sender.name}</span>
            {!isOwn && sender.role && <StatusBadge status={sender.role} />}
            <time dateTime={date}>{formatTime(date, locale)}</time>
          </div>
        )}

        <div className="chat-msg-row">
          {isOwn && draft === null && (
            <div className="chat-msg-actions">
              {onEdit && (
                <button type="button" className="btn btn-ghost btn-icon btn-small chat-msg-edit"
                  aria-label={t('Edit message')} title={t('Edit message')} onClick={() => setDraft(text)}>
                  <Icon name="edit" size={14} />
                </button>
              )}
              {onDelete && (
                <ConfirmButton
                  onConfirm={() => onDelete(message)}
                  className="btn btn-ghost btn-icon btn-small chat-msg-delete"
                  ariaLabel="Delete message"
                  title={t('Delete message')}
                  message={t('Delete this message for everyone in the chat?')}
                >
                  <Icon name="trash" size={14} />
                </ConfirmButton>
              )}
            </div>
          )}
          <div className="chat-bubble" title={formatDateTime(date, locale)}>
            {draft === null && text && <div className="chat-bubble-text">{renderText(text)}</div>}
            {draft !== null && (
              <form className="chat-edit-form" onSubmit={saveEdit}>
                <textarea aria-label={t('Edit message text')} rows={3} value={draft} readOnly={saving}
                  maxLength={MAX_MESSAGE_LENGTH} autoFocus onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && !saving) closeEdit();
                  }} />
                <EmailOptions role={sender.role} value={email} onChange={setEmail} disabled={saving}
                  idPrefix={`chat-edit-email-${message.id}`} allowSupervisorAudience={channel !== 'Students'} />
                <div className="chat-edit-actions">
                  <button type="button" className="btn btn-secondary btn-small" disabled={saving}
                    onClick={closeEdit}>{t('Cancel')}</button>
                  <button type="submit" className="btn btn-primary btn-small"
                    disabled={saving || (!draft.trim() && !attachments.length)}>
                    {saving ? t('Saving…') : t('Save')}
                  </button>
                </div>
              </form>
            )}
            {attachments.length > 0 && (
              <ul className="chat-attachments" aria-label={t('Attachments')}>
                {attachments.map((attachment) => <ChatAttachment key={attachment.id} attachment={attachment} />)}
              </ul>
            )}
            {editedAt && <small className="chat-edited" title={formatDateTime(editedAt, locale)}>{t('Edited')}</small>}
          </div>
        </div>
      </div>
    </div>
  );
}
