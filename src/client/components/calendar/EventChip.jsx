import { useCalendarText } from './calendarText.js';
import { statusColor } from '../common/StatusBadge.jsx';
import { isFinishedTask, shortTime } from './calendarUtils.js';

export default function EventChip({ item, onClick, showTime = true }) {
  const { t } = useCalendarText();
  const classes = ['cal-chip', `cal-chip-${statusColor(item.type)}`];
  if (isFinishedTask(item)) classes.push('cal-chip-done');

  function handleClick(event) {
    event.stopPropagation(); // do not also trigger the click on the day cell
    onClick(item);
  }

  return (
    <button type="button" className={classes.join(' ')} onClick={handleClick} title={`${item.title} (${t(item.type)})`}>
      {showTime && !item.allDay && <span className="cal-chip-time">{shortTime(item.eventDate)}</span>}
      <span className="cal-chip-title">{item.title}</span>
    </button>
  );
}
