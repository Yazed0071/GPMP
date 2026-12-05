import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import DashboardDates from './DashboardDates.jsx';
import DashboardUpdates from './DashboardUpdates.jsx';
import ProgressList from './ProgressList.jsx';
import { formatDate, isOverdue, plural } from '../../utils/format.js';

function progressRows({ group, project, progress, proposalStatus, milestones }, t) {
  const details = [
    group.supervisorName || t('No supervisor yet'),
    plural(group.memberCount, 'student'),
    proposalStatus && t('Proposal: {status}', { status: t(proposalStatus).toLowerCase() }),
  ].filter(Boolean);

  return [
    {
      key: 'project',
      title: project?.title || t('Set up project'),
      meta: details.join(' · '),
      progress: progress.total > 0 ? progress.percent : null,
      status: project?.status,
      to: '/project',
    },
    ...milestones.map((milestone) => ({
      key: `milestone-${milestone.id}`,
      title: milestone.title,
      meta: t('Due {date}', { date: formatDate(milestone.dueDate) }),
      progress: milestone.progress,
      status:
        milestone.status !== 'Completed' && isOverdue(milestone.dueDate)
          ? 'Overdue'
          : milestone.status,
      to: milestone.link,
    })),
  ];
}

export default function StudentDashboard({ data }) {
  const { t } = useLocale();
  const { group, project, stats, upcoming, recentActivity, announcements } = data;
  const taskLabel = stats.myOpenTasks > 0 ? plural(stats.myOpenTasks, 'open task') : t('View tasks');

  return (
    <div className="dash-home">
      <h1 className="sr-only">{t('Dashboard')}</h1>
      <div className="dash-grid">
        <Card title={t('My project')} flush>
          {group ? (
            <ProgressList items={progressRows(data, t)} />
          ) : (
            <p className="dash-empty">{t('You have not been assigned to a group yet.')}</p>
          )}
          <div className="dash-actions">
            {group ? (
              <Link to="/tasks">
                {stats.overdueTasks > 0
                  ? plural(stats.overdueTasks, 'overdue task')
                  : taskLabel}
              </Link>
            ) : (
              <Link to="/resources">{t('Resources')}</Link>
            )}
            {group && !project && !group.supervisorName && (
              <Link to="/supervisors">{t('Find a supervisor')}</Link>
            )}
            {stats.unreadMessages > 0 && (
              <Link to={group ? '/chat' : '/notifications'}>
                {plural(stats.unreadMessages, 'unread message')}
              </Link>
            )}
          </div>
        </Card>

        <DashboardDates items={upcoming} />
      </div>

      <DashboardUpdates announcements={announcements} activity={recentActivity} />
    </div>
  );
}
