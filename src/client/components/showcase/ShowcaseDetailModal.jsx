import { useLocale } from '../../context/LocaleContext.jsx';
import Modal from '../common/Modal.jsx';
import Loading from '../common/Loading.jsx';
import ErrorMessage from '../common/ErrorMessage.jsx';
import EmptyState from '../common/EmptyState.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import Avatar from '../common/Avatar.jsx';
import Icon from '../common/Icon.jsx';
import ShowcaseVideo from './ShowcaseVideo.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { downloadShowcaseDocument, getShowcaseProject } from '../../api/showcase.js';
import { formatDate, formatFileSize } from '../../utils/format.js';
import { fileIconName } from '../../utils/files.js';
import { getExaminers } from '../../utils/examiners.js';

// The content of the modal (only rendered while the modal is open)
function ShowcaseDetail({ projectId }) {
  const { t, locale } = useLocale();
  const toast = useToast();
  const { data: project, loading, error, reload } = useApi(() => getShowcaseProject(projectId), [projectId]);

  if (loading) return <Loading />;
  if (error) return <ErrorMessage error={error} onRetry={reload} />;

  async function handleDownload(document) {
    try {
      await downloadShowcaseDocument(project.id, document);
    } catch (err) {
      toast.error(err);
    }
  }

  return (
    <div className="stack-lg">
      <div className="show-detail-meta">
        <StatusBadge status={project.status} dot />
        {project.academicYear && <span className="badge badge-navy">{project.academicYear}</span>}
        <span className="muted small">{project.groupName}</span>
        {project.completedAt && <span className="muted small">{t('· Completed') + ' '}{formatDate(project.completedAt, locale)}</span>}
      </div>

      {project.hasVideo ? (
        // ShowcaseVideo frees the temporary video address when the modal closes
        <ShowcaseVideo projectId={project.id} title={project.title} />
      ) : (
        <div className="show-video-placeholder">
          <span className="muted small">
            <Icon name="video" size={18} />{' ' + t('No demo video was uploaded for this project.')}</span>
        </div>
      )}

      <section>
        <p className="show-label">{t('About the project')}</p>
        <p className="show-detail-text">{project.showcaseDescription || project.description}</p>
        {project.showcaseDescription && project.description && (
          <details className="mt-1">
            <summary className="link-text small">{t('Original project description')}</summary>
            <p className="show-detail-text small mt-1">{project.description}</p>
          </details>
        )}
      </section>

      <div className="show-detail-columns">
        <section>
          <p className="show-label">{t('Team')}</p>
          <ul className="show-people">
            {project.memberDetails.map((member, index) => (
              <li key={`${member.name}-${index}`}>
                <Avatar name={member.name} size="small" />
                <div>
                  {member.name}
                  {member.major && <span>{member.major}</span>}
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <p className="show-label">{t('Supervision')}</p>
          <ul className="show-people">
            <li>
              <Avatar name={project.supervisorName || '?'} size="small" />
              <div>
                {project.supervisorName || t('Not recorded')}
                <span>{t('Supervisor')}</span>
              </div>
            </li>
            {getExaminers(project).map((examiner) => (
              <li key={examiner.id ?? examiner.name}>
                <Avatar name={examiner.name} size="small" />
                <div>
                  {examiner.name}
                  <span>{t('Examiner')}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section>
        <p className="show-label">{t('Final documents')}</p>
        {project.documents.length === 0 ? (
          <EmptyState compact icon="document" title={t('No documents')} message={t('This project has no final documents yet.')} />
        ) : (
          <ul className="show-docs">
            {project.documents.map((document) => (
              <li key={document.id}>
                <span className="icon-tile tile-blue show-doc-icon">
                  <Icon name={fileIconName(document.name)} size={18} />
                </span>
                <div className="show-doc-text">
                  <strong title={document.name}>{document.name}</strong>
                  <span className="meta">{formatFileSize(document.size)}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => handleDownload(document)}
                  aria-label={t('Download {value1}', { value1: document.name })}
                >
                  <Icon name="download" size={16} /> <span className="hide-mobile">{t('Download')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function ShowcaseDetailModal({ projectId, title, onClose }) {
  const { t } = useLocale();
  return (
    <Modal open={projectId !== null} onClose={onClose} title={title || t('Project details')} size="large">
      {projectId !== null && <ShowcaseDetail projectId={projectId} />}
    </Modal>
  );
}
