import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import Breakdown from './Breakdown.jsx';
import DashboardDates from './DashboardDates.jsx';
import DashboardUpdates from './DashboardUpdates.jsx';
import { plural } from '../../utils/format.js';

export default function AdminDashboard({ data }) {
  const { t } = useLocale();
  const { stats, attention, upcoming, recentActivity, announcements } = data;
  const needsAttention = attention.length > 0 || stats.studentsWithoutGroup > 0 || stats.pendingProposals > 0;

  return (
    <div className="dash-home">
      <h1 className="sr-only">{t('Dashboard')}</h1>
      <div className="dash-grid">
        <Card title={t('Needs attention')} actions={<Link to="/groups">{t('All groups')}</Link>} flush>
          {needsAttention ? (
            <ul className="dash-admin-list">
              {stats.pendingProposals > 0 && (
                <li>
                  <Link to="/proposals" className="dash-progress-row">
                    <strong>{plural(stats.pendingProposals, 'proposal')}{' ' + t('in review')}</strong>
                  </Link>
                </li>
              )}
              {stats.studentsWithoutGroup > 0 && (
                <li>
                  <Link to="/groups" className="dash-progress-row">
                    <strong>{plural(stats.studentsWithoutGroup, 'student')}{' ' + t('without a group')}</strong>
                  </Link>
                </li>
              )}
              {attention.map((group) => (
                <li key={group.id}>
                  <Link to={`/groups/${group.id}`} className="dash-progress-row">
                    <span className="dash-progress-title">
                      <strong>{group.name}</strong>
                      <span className="meta">{group.issues.map((issue) => t(issue)).join(' · ')}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dash-empty">{t('No items need attention.')}</p>
          )}
        </Card>

        <DashboardDates items={upcoming} />
      </div>

      <div className="dash-secondary">
        <details>
          <summary>{t('Platform overview')}</summary>
          <div className="dash-overview">
            <Breakdown title={t('Users by role')} counts={stats.usersByRole} />
            <Breakdown title={t('Projects by status')} counts={stats.projectsByStatus} />
            <Breakdown title={t('Proposals by status')} counts={stats.proposalsByStatus} />
          </div>
          <div className="dash-actions">
            <Link to="/users">{stats.activeUsers}{' ' + t('of') + ' '}{stats.totalUsers}{' ' + t('users active')}</Link>
            <Link to="/groups">{plural(stats.groups, 'group')}</Link>
            <Link to="/supervisors">{plural(stats.availableSupervisors, 'available supervisor')}</Link>
          </div>
        </details>
      </div>

      <DashboardUpdates announcements={announcements} activity={recentActivity} showGroup />
    </div>
  );
}
