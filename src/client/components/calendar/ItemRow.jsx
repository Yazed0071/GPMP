import { useCalendarText } from './calendarText.js';
import StatusBadge, { statusColor } from '../common/StatusBadge.jsx';
import Icon from '../common/Icon.jsx';
import { itemTimeLabel, itemDayKeys, isFinishedTask } from './calendarUtils.js';

export default function ItemRow({ item, day, onClick }) {
  const { t } = useCalendarText();
  const finished = isFinishedTask(item);
  const continues = Boolean(day) && itemDayKeys(item)[0] !== day;

  return (
    <button
      type="button"
      className={finished ? 'cal-item-row cal-item-row-done' : 'cal-item-row'}
      onClick={() => onClick(item)}
    >
      <span className="cal-item-time">{continues ? t('Ongoing') : itemTimeLabel(item)}</span>
      <span className={`cal-item-bar cal-dot-${statusColor(item.type)}`} aria-hidden="true" />
      <span className="cal-item-text">
        <strong>{item.title}</strong>
        <span className="meta">
          <span>{item.isShared ? t('Academic calendar') : item.groupName}</span>
          {item.location && (
            <span className="cal-item-location">
              <Icon name="mapPin" size={13} /> {item.location}
            </span>
          )}
        </span>
      </span>
      <span className="cal-item-badges">
        {item.priority === 'High' && <StatusBadge status="High">{t("High priority")}</StatusBadge>}
        {item.source === 'task' ? (
          <StatusBadge status={t(item.isMilestone ? 'Milestone' : item.status)}>
            {t(item.isMilestone ? 'Milestone' : item.status)}
          </StatusBadge>
        ) : (
          <StatusBadge status={item.type} />
        )}
      </span>
    </button>
  );
}
