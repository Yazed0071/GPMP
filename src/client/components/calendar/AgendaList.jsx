import { useCalendarText } from './calendarText.js';
import EmptyState from '../common/EmptyState.jsx';
import ItemRow from './ItemRow.jsx';
import { formatLongDate, todayISO } from '../../utils/format.js';
import { dayKey } from './calendarUtils.js';

export default function AgendaList({ month, itemsByDay, onItemClick }) {
  const { t } = useCalendarText();
  const monthPrefix = dayKey(month).slice(0, 7); // e.g. "2026-10"
  const today = todayISO();
  const days = Object.keys(itemsByDay)
    .filter((key) => key.startsWith(monthPrefix))
    .sort();

  if (days.length === 0) {
    return (
      <EmptyState
        icon="calendar"
        title={t("Nothing planned this month")}
        message={t("Meetings, deadlines and academic dates for this month will appear here.")}
      />
    );
  }

  return (
    <div className="cal-agenda">
      {days.map((key) => (
        <section key={key} className="cal-agenda-day">
          <h3 className={key === today ? 'cal-agenda-date cal-agenda-today' : 'cal-agenda-date'}>
            {formatLongDate(key)}
            {key === today && <span className="badge badge-teal">{t("Today")}</span>}
          </h3>
          <ul className="cal-agenda-items">
            {itemsByDay[key].map((item) => (
              <li key={item.id}>
                <ItemRow item={item} day={key} onClick={onItemClick} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
