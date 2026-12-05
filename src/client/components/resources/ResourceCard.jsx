import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from '../common/Icon.jsx';
import StatusBadge, { statusColor } from '../common/StatusBadge.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import { categoryInfo, hostName } from './categories.js';

export default function ResourceCard({ resource, onEdit, onDelete }) {
  const { t } = useLocale();
  const { title, description, url, category, canEdit } = resource;
  const info = categoryInfo(category);

  return (
    <article className="res-card">
      <div className="res-card-top">
        <span className={`icon-tile tile-${statusColor(category)} res-tile`} aria-hidden="true">
          {info.emoji}
        </span>
        {canEdit && (
          <div className="res-card-actions">
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-small"
              onClick={() => onEdit(resource)}
              aria-label={t('Edit resource: {value1}', { value1: title })}
              title={t('Edit')}
            >
              <Icon name="edit" size={16} />
            </button>
            <ConfirmButton
              onConfirm={() => onDelete(resource)}
              className="btn btn-ghost btn-icon btn-small res-delete"
              ariaLabel={t('Delete resource: {name}', { name: title })}
              title={t('Delete resource')}
              message={t('Delete "{value1}" from the resources page?', { value1: title })}
            >
              <Icon name="trash" size={16} />
            </ConfirmButton>
          </div>
        )}
      </div>

      <h2 className="res-title">{title}</h2>
      <p className={description ? 'res-desc' : 'res-desc res-desc-empty'}>{description || t('No description.')}</p>

      <div className="res-footer">
        <StatusBadge status={category} />
        <span className="res-host truncate" title={url}>
          {hostName(url)}
        </span>
        <a className="res-open" href={url} target="_blank" rel="noreferrer">{t('Open') + ' '}<Icon name="externalLink" size={14} />
          <span className="sr-only"> {title}{' ' + t('(opens in a new tab)')}</span>
        </a>
      </div>
    </article>
  );
}
