import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from './Icon.jsx';

export default function Tabs({ tabs = [], active, onChange, ariaLabel = 'Views' }) {
  const { t } = useLocale();
  // Allow plain strings as a shortcut: 'All' -> { value: 'All', label: 'All' }
  const items = tabs.map((tab) => (typeof tab === 'string' ? { value: tab, label: tab } : tab));

  return (
    <div className="tabs" role="tablist" aria-label={t(ariaLabel)}>
      {items.map((tab) => {
        const selected = tab.value === active;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            className={selected ? 'tab active' : 'tab'}
            onClick={() => onChange(tab.value)}
          >
            {tab.icon && <Icon name={tab.icon} size={16} />}
            {t(tab.label)}
            {tab.count !== undefined && tab.count !== null && (
              <span className="tab-count">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
