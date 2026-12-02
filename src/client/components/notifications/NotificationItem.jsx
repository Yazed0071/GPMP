import Icon from '../common/Icon.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import { timeAgo, formatDateTime } from '../../utils/format.js';
import { notificationStyle } from './notificationUtils.js';

export default function NotificationItem({ notification, onOpen, actions, compact = false }) {
  const { type, title, message, isRead, createdAt } = notification;
  const { icon, color } = notificationStyle(type);

  return (
    <li className={`notif-item ${isRead ? '' : 'notif-unread'} ${compact ? 'notif-compact' : ''}`.trim()}>
      <button type="button" className="notif-item-main" onClick={() => onOpen(notification)}>
        <span className={`icon-tile tile-${color} notif-icon`}>
          <Icon name={icon} size={compact ? 16 : 18} />
        </span>
        <span className="notif-text">
          <span className="notif-title">{title}</span>
          {message && <span className="notif-message">{message}</span>}
          <span className="notif-meta">
            {!compact && <StatusBadge status={type} />}
            <time dateTime={createdAt} title={formatDateTime(createdAt)}>
              {timeAgo(createdAt)}
            </time>
          </span>
        </span>
        {!isRead && (
          <span className="notif-dot">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </button>
      {actions && <div className="notif-actions">{actions}</div>}
    </li>
  );
}
