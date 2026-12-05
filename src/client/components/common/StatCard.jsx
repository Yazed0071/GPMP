import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';

export default function StatCard({ value, label, tag, tagColor = 'green', to }) {
  const { t } = useLocale();
  const content = (
    <>
      <div className="stat-card-main">
        <span className="stat-card-value">{value}</span>
        <span className="stat-card-label">{t(label)}</span>
      </div>
      {tag && <span className={`badge badge-${tagColor}`}>{t(tag)}</span>}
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
