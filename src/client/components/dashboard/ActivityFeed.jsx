import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import { timeAgo, formatDateTime } from '../../utils/format.js';

export default function ActivityFeed({ items, showGroup = false }) {
  const { t, locale } = useLocale();
  if (!items || items.length === 0) {
    return <p className="dash-empty">{t('No activity yet.')}</p>;
  }

  return (
    <ul className="dash-activity">
      {items.map((item) => (
        <li key={item.id} className="dash-activity-item">
          <p className="dash-activity-text">
            <strong>{item.actor}</strong> {t(item.text)} <Link to={item.link}>{item.target}</Link>
            {item.eventDate && <span className="muted"> · {formatDateTime(item.eventDate, locale)}</span>}
          </p>
          <span className="meta">
            <span>{timeAgo(item.date, locale)}</span>
            {showGroup && item.groupName && <span>{item.groupName}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
