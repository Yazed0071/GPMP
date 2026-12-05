import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import ActivityFeed from './ActivityFeed.jsx';
import AnnouncementList from './AnnouncementList.jsx';

export default function DashboardUpdates({ announcements, activity, showGroup }) {
  const { t } = useLocale();
  return (
    <div className="dash-secondary">
      <details>
        <summary>{t('Announcements')}</summary>
        <AnnouncementList items={announcements} />
        <div className="dash-actions">
          <Link to="/announcements">{t('All announcements')}</Link>
        </div>
      </details>
      <details>
        <summary>{t('Recent activity')}</summary>
        <ActivityFeed items={activity} showGroup={showGroup} />
      </details>
    </div>
  );
}
