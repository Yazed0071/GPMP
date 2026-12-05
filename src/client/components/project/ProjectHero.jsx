import { useLocale } from '../../context/LocaleContext.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import Icon from '../common/Icon.jsx';
import { plural } from '../../utils/format.js';

export default function ProjectHero({ project, groupName, progress, actions }) {
  const { t } = useLocale();
  const percent = progress?.percent || 0;

  return (
    <section className="hero proj-hero">
      <div className="proj-hero-main">
        <div className="proj-hero-tags">
          <StatusBadge status={project.status} dot />
          {groupName && (
            <span className="proj-hero-tag">
              <Icon name="users" size={14} /> {groupName}
            </span>
          )}
          {project.academicYear && (
            <span className="proj-hero-tag">
              <Icon name="calendar" size={14} /> {project.academicYear}
            </span>
          )}
        </div>
        <h2>{project.title}</h2>
        <p className="proj-hero-description">{project.description || t('No description yet.')}</p>
        {actions && <div className="proj-hero-actions">{actions}</div>}
      </div>

      <div className="proj-hero-progress" aria-label={t('Project {value1}% complete', { value1: percent })}>
        <strong>{percent}%</strong>
        <span>{t('Project complete')}</span>
        <div className="proj-hero-bar" aria-hidden="true">
          <div style={{ width: `${percent}%` }} />
        </div>
        <span>
          {progress?.total
            ? t('{value1} of {value2} completed', { value1: progress.completed, value2: plural(progress.total, 'task') })
            : t('No tasks yet')}
        </span>
      </div>
    </section>
  );
}
