import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Avatar from '../common/Avatar.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import Icon from '../common/Icon.jsx';
import GroupStageBadge from './GroupStageBadge.jsx';
import ProgressBar from '../common/ProgressBar.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import { plural } from '../../utils/format.js';
import { examinerNames } from '../../utils/examiners.js';
import { FINISHED_STATUSES } from '../../api/projects.js';

export default function GroupCard({ group, isAdmin = false, onEdit, onDelete }) {
  const { t } = useLocale();
  const { project, members } = group;
  // Groups with a finished project are kept for the archive (the backend refuses to delete them)
  const canDelete = isAdmin && !(project && FINISHED_STATUSES.includes(project.status));

  return (
    <article className="proj-group-card">
      <div className="proj-group-card-head">
        <span className="icon-tile tile-teal">
          <Icon name="users" size={20} />
        </span>
        <div className="proj-list-text">
          <h3>
            <Link to={`/groups/${group.id}`}>{group.name}</Link>
          </h3>
          <div className="meta">
            <span>{plural(members.length, 'member')}</span>
            <GroupStageBadge stage={group.projectStage} />
          </div>
        </div>
        {project ? <StatusBadge status={project.status} /> : <StatusBadge status="To Do">{t('No project')}</StatusBadge>}
      </div>

      <p className="proj-group-title">{project ? project.title : t('No project created yet')}</p>
      <ProgressBar value={group.progress.percent} label={t('Task progress')} showValue size="small" />

      <div className="proj-group-staff">
        <span>
          <Icon name="supervisor" size={15} /> {group.supervisor?.name || t('No supervisor yet')}
        </span>
        <span>
          <Icon name="eye" size={15} /> {examinerNames(group) || t('No examiners yet')}
        </span>
        {group.latestProposalStatus && (
          <span>
            <Icon name="proposal" size={15} />{' ' + t('Proposal') + ' '}<StatusBadge status={group.latestProposalStatus} />
          </span>
        )}
      </div>

      <div className="proj-group-card-foot">
        <div className="avatar-stack">
          {members.slice(0, 4).map((member) => (
            <Avatar key={member.studentId} name={member.name} size="small" />
          ))}
        </div>
        <div className="actions">
          {isAdmin && (
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-small"
              onClick={() => onEdit(group)}
              aria-label={t('Edit {value1}', { value1: group.name })}
            >
              <Icon name="edit" size={16} />
            </button>
          )}
          {canDelete && (
            <ConfirmButton
              className="btn btn-ghost btn-icon btn-small"
              ariaLabel={t('Delete {name}', { name: group.name })}
              title={t('Delete this group?')}
              message={t('"{value1}" will be deleted with its project, tasks, files, calendar and chat. Its students will have no group. This cannot be undone.', { value1: group.name })}
              onConfirm={() => onDelete(group)}
            >
              <Icon name="trash" size={16} />
            </ConfirmButton>
          )}
          <Link to={`/groups/${group.id}`} className="btn btn-secondary btn-small">{t('Open')}</Link>
        </div>
      </div>
    </article>
  );
}
