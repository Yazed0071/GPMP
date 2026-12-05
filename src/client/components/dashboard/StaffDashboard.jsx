import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import DashboardDates from './DashboardDates.jsx';
import DashboardUpdates from './DashboardUpdates.jsx';
import ProgressList from './ProgressList.jsx';
import { plural } from '../../utils/format.js';

function groupRows(groups, t) {
  return groups.map((group) => {
    const details = [group.projectTitle || t('No project yet'), plural(group.memberCount, 'student')];
    if (group.pendingSubmissions > 0) details.push(t('{count} to review', { count: group.pendingSubmissions }));
    if (group.overdueTasks > 0) details.push(t('{count} overdue', { count: group.overdueTasks }));

    return {
      key: group.id,
      title: group.name,
      meta: details.join(' · '),
      progress: group.totalTasks > 0 ? group.progress : null,
      status: group.projectStatus,
      to: `/groups/${group.id}`,
    };
  });
}

export default function StaffDashboard({ data }) {
  const { t } = useLocale();
  const { groups, stats, upcoming, recentActivity, announcements } = data;
  const pendingWork = [
    stats.pendingProposals > 0 && {
      to: '/proposals',
      label: t('{count} to review', { count: plural(stats.pendingProposals, 'proposal') }),
    },
    stats.submissionsToReview > 0 && {
      to: '/tasks',
      label: t('{count} to review', { count: plural(stats.submissionsToReview, 'submission') }),
    },
    stats.unreadMessages > 0 && {
      to: '/chat',
      label: plural(stats.unreadMessages, 'unread message'),
    },
  ].filter(Boolean);

  return (
    <div className="dash-home">
      <h1 className="sr-only">{t('Dashboard')}</h1>
      <div className="dash-grid">
        <Card title={t('My groups')} actions={<Link to="/groups">{t('All groups')}</Link>} flush>
          {pendingWork.length > 0 && (
            <div className="dash-actions dash-actions-top">
              {pendingWork.map(({ to, label }) => (
                <Link key={to} to={to}>{label}</Link>
              ))}
            </div>
          )}
          {groups.length ? (
            <ProgressList items={groupRows(groups, t)} />
          ) : (
            <p className="dash-empty">{t('No groups assigned yet.')}</p>
          )}
        </Card>

        <DashboardDates items={upcoming} />
      </div>

      <DashboardUpdates announcements={announcements} activity={recentActivity} showGroup />
    </div>
  );
}
