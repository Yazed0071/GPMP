import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from './Icon.jsx';

export default function EmptyState({ icon = 'folder', title, message, action, compact = false }) {
  const { t } = useLocale();
  return (
    <div className={compact ? 'empty-state empty-state-compact' : 'empty-state'}>
      <span className="empty-state-icon">
        <Icon name={icon} size={compact ? 22 : 28} />
      </span>
      {title && <h3>{title}</h3>}
      {message && <p>{t(message)}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}
