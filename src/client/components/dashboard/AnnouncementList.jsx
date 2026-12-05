import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import { timeAgo } from '../../utils/format.js';

export default function AnnouncementList({ items }) {
  const { t, locale } = useLocale();
  if (!items || items.length === 0) {
    return <p className="dash-empty">{t('No announcements yet.')}</p>;
  }

  return (
    <ul className="dash-announcements">
      {items.map((announcement) => (
        <li key={announcement.id}>
          <Link to="/announcements" className="dash-announcement">
            <span className="dash-announcement-text">
              <strong>{announcement.title}</strong>
              <span className="dash-announcement-excerpt">{announcement.excerpt}</span>
              <span className="meta">
                <span>{announcement.publisherName || 'GPMP'}</span>
                <span>{timeAgo(announcement.date, locale)}</span>
                {announcement.groupName && <span>{announcement.groupName}</span>}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
