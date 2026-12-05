import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import UpcomingList from '../calendar/UpcomingList.jsx';

export default function DashboardDates({ items }) {
  const { t } = useLocale();
  return (
    <Card title={t('Upcoming dates')} actions={<Link to="/calendar">{t('Calendar')}</Link>} flush>
      {items?.length ? (
        <UpcomingList items={items.slice(0, 3)} />
      ) : (
        <p className="dash-empty">{t('No upcoming dates.')}</p>
      )}
    </Card>
  );
}
