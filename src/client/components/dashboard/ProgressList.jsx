import { Link } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import ProgressBar from '../common/ProgressBar.jsx';
import StatusBadge from '../common/StatusBadge.jsx';

export default function ProgressList({ items }) {
  return (
    <ul className="dash-progress-list">
      {items.map((item) => {
        const color = item.color || 'teal';
        const content = (
          <>
            <span className={`icon-tile tile-${color}`}>
              <Icon name={item.icon} size={20} />
            </span>
            <span className="dash-progress-body">
              <span className="dash-progress-head">
                <span className="dash-progress-title">
                  <strong>{item.title}</strong>
                  {item.meta && <span className="meta">{item.meta}</span>}
                </span>
                {item.status && <StatusBadge status={item.status} />}
              </span>
              <span className="dash-progress-bar">
                <ProgressBar value={item.progress} size="small" color={color} />
                <span className="dash-progress-value">{item.progress}%</span>
              </span>
            </span>
          </>
        );

        return (
          <li key={item.key}>
            {item.to ? (
              <Link to={item.to} className="dash-progress-row">
                {content}
              </Link>
            ) : (
              <div className="dash-progress-row">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
