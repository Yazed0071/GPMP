import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Avatar from '../common/Avatar.jsx';
import Icon from '../common/Icon.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import { formatDate, formatDateTime, toDate } from '../../utils/format.js';
import { audienceColor, audienceLabel } from './audience.js';

// Long texts are shortened until the user clicks "Read more"
const LONG_TEXT_CHARS = 320;
const LONG_TEXT_LINES = 5;
// Announcements newer than this get a "New" badge
const NEW_FOR_MS = 3 * 24 * 60 * 60 * 1000;

export default function AnnouncementCard({ announcement, onEdit, onDelete }) {
  const { t, locale } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const { title, content, publisher, editedAt, canEdit } = announcement;

  const date = toDate(announcement.date);
  const isNew = date && Date.now() - date.getTime() < NEW_FOR_MS;
  const isLong = content.length > LONG_TEXT_CHARS || content.split('\n').length > LONG_TEXT_LINES;

  return (
    <article className="ann-card">
      {date && (
        <div className="ann-date" aria-hidden="true">
          <strong>{date.toLocaleDateString(locale, { day: 'numeric' })}</strong>
          <span>{date.toLocaleDateString(locale, { month: 'short' })}</span>
        </div>
      )}

      <div className="ann-body">
        <div className="ann-head">
          <h2 className="ann-title" dir="auto">{title}</h2>
          <div className="ann-badges">
            {isNew && <span className="badge badge-green">{t('New')}</span>}
            <span className={`badge badge-${audienceColor(announcement)}`}>
              <Icon name={announcement.group ? 'users' : 'megaphone'} size={12} />
              {audienceLabel(announcement, t)}
            </span>
          </div>
        </div>

        <p dir="auto" className={`ann-content ${isLong && !expanded ? 'ann-content-clamped' : ''}`.trim()}>{content}</p>
        {isLong && (
          <button
            type="button"
            className="link-button small ann-more"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
          >
            {expanded ? t('Show less') : t('Read more')}
          </button>
        )}

        <div className="ann-footer">
          <div className="ann-meta">
            {publisher ? (
              <>
                <Avatar name={publisher.name} size="small" />
                <span className="ann-publisher">{publisher.name}</span>
                <StatusBadge status={publisher.role} />
              </>
            ) : (
              <span className="ann-publisher">{t('Former user')}</span>
            )}
            <span aria-hidden="true">·</span>
            <time dateTime={announcement.date} title={formatDateTime(announcement.date, locale)}>
              {formatDate(announcement.date, locale)}
            </time>
            {editedAt && (
              <span className="ann-edited" title={t('Edited {value1}', { value1: formatDateTime(editedAt) })}>
                <Icon name="edit" size={12} />{' ' + t('Edited')}</span>
            )}
          </div>

          {canEdit && (
            <div className="ann-actions">
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-small"
                onClick={() => onEdit(announcement)}
                aria-label={t('Edit announcement: {value1}', { value1: title })}
                title={t('Edit')}
              >
                <Icon name="edit" size={16} />
              </button>
              <ConfirmButton
                onConfirm={() => onDelete(announcement)}
                className="btn btn-ghost btn-icon btn-small ann-delete"
                ariaLabel={t('Delete announcement: {name}', { name: title })}
                title={t('Delete announcement')}
                message={t('Delete "{value1}"? Everyone who could see it will no longer find it.', { value1: title })}
              >
                <Icon name="trash" size={16} />
              </ConfirmButton>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
