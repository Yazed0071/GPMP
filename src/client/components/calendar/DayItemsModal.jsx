import { useCalendarText } from './calendarText.js';
import Modal from '../common/Modal.jsx';
import Icon from '../common/Icon.jsx';
import EmptyState from '../common/EmptyState.jsx';
import ItemRow from './ItemRow.jsx';
import { formatLongDate } from '../../utils/format.js';
import { isPastDay } from './calendarUtils.js';

export default function DayItemsModal({ day, items, canAdd, onClose, onItemClick, onAdd }) {
  const { t } = useCalendarText();
  if (!day) return null;
  const showAdd = canAdd && !isPastDay(day);

  const footer = (
    <>
      <button type="button" className="btn btn-secondary" onClick={onClose}> {t("Close")} </button>
      {showAdd && (
        <button type="button" className="btn btn-primary" onClick={() => onAdd(day)}>
          <Icon name="plus" size={16} /> {t("Add event")} </button>
      )}
    </>
  );

  return (
    <Modal open onClose={onClose} title={formatLongDate(day)} footer={footer}>
      {items.length === 0 ? (
        <EmptyState compact icon="calendar" title={t("Nothing planned for this day")} />
      ) : (
        <ul className="cal-agenda-items">
          {items.map((item) => (
            <li key={item.id}>
              <ItemRow item={item} day={day} onClick={onItemClick} />
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
