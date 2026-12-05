import { useLocale } from '../../context/LocaleContext.jsx';
import { useEffect } from 'react';
import Modal from '../common/Modal.jsx';
import Icon from '../common/Icon.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import { formatDate } from '../../utils/format.js';

export default function PosterViewer({ posters, index, onChange, onDelete }) {
  const { t, locale } = useLocale();
  const poster = index === null ? null : posters[index];
  const hasPrevious = index > 0;
  const hasNext = index !== null && index < posters.length - 1;

  // Left / right arrow keys move to the previous / next poster
  useEffect(() => {
    if (!poster) return undefined;
    function handleKey(event) {
      if (event.target.closest?.('input, textarea, select')) return;
      if (event.key === 'ArrowLeft' && hasPrevious) onChange(index - 1);
      if (event.key === 'ArrowRight' && hasNext) onChange(index + 1);
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [poster, index, hasPrevious, hasNext, onChange]);

  if (!poster) return <Modal open={false} onClose={() => onChange(null)} />;

  return (
    <Modal open onClose={() => onChange(null)} title={poster.title} size="large">
      <div className="poster-viewer">
        <div className="poster-viewer-image">
          <img src={poster.imageUrl} alt={t('Poster: {value1}', { value1: poster.title })} width={poster.width || undefined} height={poster.height || undefined} />
        </div>

        <aside className="poster-viewer-info">
          <p className="poster-viewer-group">
            {poster.groupName}
            {poster.academicYear && <span className="badge badge-gray">{poster.academicYear}</span>}
          </p>
          {poster.projectTitle && poster.projectTitle !== poster.title && (
            <p className="muted small">{t('Project:') + ' '}{poster.projectTitle}</p>
          )}
          {poster.summary && <p className="poster-viewer-summary">{poster.summary}</p>}

          <dl className="poster-viewer-facts">
            {poster.members.length > 0 && (
              <>
                <dt>{t('Team')}</dt>
                <dd>{poster.members.join(', ')}</dd>
              </>
            )}
            {poster.supervisorName && (
              <>
                <dt>{t('Supervisor')}</dt>
                <dd>{poster.supervisorName}</dd>
              </>
            )}
            <dt>{t('Posted')}</dt>
            <dd>{formatDate(poster.updatedAt, locale)}</dd>
          </dl>

          <div className="poster-viewer-actions">
            <a className="btn btn-secondary btn-small" href={poster.imageUrl} target="_blank" rel="noreferrer">
              <Icon name="externalLink" size={15} />{' ' + t('Full size')}</a>
            {poster.canDelete && (
              <ConfirmButton
                className="btn btn-ghost btn-small text-danger"
                title={t('Remove this poster?')}
                message={t('It disappears from the public Posters page. The team can post a new one at any time.')}
                confirmLabel={t('Remove poster')}
                onConfirm={() => onDelete(poster)}
              >
                <Icon name="trash" size={15} />{' ' + t('Remove')}</ConfirmButton>
            )}
          </div>

          <div className="poster-viewer-nav">
            <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange(index - 1)} disabled={!hasPrevious}>
              <Icon name="chevronLeft" size={16} />{' ' + t('Previous')}</button>
            <span className="muted small">
              {index + 1}{' ' + t('of') + ' '}{posters.length}
            </span>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange(index + 1)} disabled={!hasNext}>{t('Next') + ' '}<Icon name="chevronRight" size={16} />
            </button>
          </div>
        </aside>
      </div>
    </Modal>
  );
}
