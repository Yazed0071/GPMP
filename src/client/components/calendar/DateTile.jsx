import { useCalendarText } from './calendarText.js';
import { toDate } from '../../utils/format.js';
import '../../styles/calendar.css';

export default function DateTile({ date, color = 'teal' }) {
  const { locale } = useCalendarText();
  const value = toDate(date);
  if (!value) return null;

  return (
    <span className={`cal-date-tile cal-date-tile-${color}`} aria-hidden="true">
      <span className="cal-date-tile-month">{value.toLocaleDateString(locale, { month: 'short' })}</span>
      <span className="cal-date-tile-day">{value.getDate()}</span>
    </span>
  );
}
