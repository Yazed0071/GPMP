import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export default function StatCard({ icon, color = 'teal', value, label, tag, tagColor = 'green', to }) {
  const content = (
    <>
      <div className="stat-card-top">
        {icon && (
          <span className={`icon-tile tile-${color}`}>
            <Icon name={icon} size={20} />
          </span>
        )}
        {tag && <span className={`badge badge-${tagColor}`}>{tag}</span>}
      </div>
      <div className="stat-card-value">{value}</div>
      <div className="stat-card-label">{label}</div>
    </>
  );

  if (to) {
    return (
      <Link to={to} className="stat-card stat-card-link">
        {content}
      </Link>
    );
  }
  return <div className="stat-card">{content}</div>;
}
