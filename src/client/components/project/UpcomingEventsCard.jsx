import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import EmptyState from '../common/EmptyState.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import { formatDateTime, toDate } from '../../utils/format.js';

// "OCT" and "14" for the small date tile
function dateParts(value, locale) {
  const date = toDate(value);
  if (!date) return { month: '', day: '' };
  return {
    month: date.toLocaleDateString(locale, { month: 'short' }),
    day: date.toLocaleDateString(locale, { day: 'numeric' }),
  };
}

export default function UpcomingEventsCard({ events = [], groupId }) {
  const { t, locale } = useLocale();
  return (
    <Card
      title={t('Upcoming events')}
      icon="calendar"
      iconColor="purple"
      flush
      actions={<Link to={`/calendar?groupId=${groupId}`}>{t('Calendar')}</Link>}
    >
      {events.length === 0 ? (
        <EmptyState compact icon="calendar" title={t('Nothing scheduled')} message={t('Meetings and deadlines will appear here.')} />
      ) : (
        <ul className="list">
          {events.map((event) => {
            const { month, day } = dateParts(event.eventDate, locale);
            return (
              <li key={event.id}>
                <div className="proj-date-tile" aria-hidden="true">
                  <span>{month}</span>
                  <strong>{day}</strong>
                </div>
                <div className="proj-list-text">
                  <strong title={event.title}>{event.title}</strong>
                  <div className="meta">
                    <StatusBadge status={event.type} />
                    <span>{formatDateTime(event.eventDate, locale)}</span>
                    {event.location && <span>{event.location}</span>}
                    {event.isShared && <span>{t('Academic calendar')}</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
