import { Link } from 'react-router-dom';
import ProgressBar from '../common/ProgressBar.jsx';
import StatusBadge from '../common/StatusBadge.jsx';

export default function ProgressList({ items }) {
  return (
    <ul className="dash-progress-list">
      {items.map((item) => {
        const content = (
          <div className="dash-progress-body">
            <div className="dash-progress-head">
              <span className="dash-progress-title">
                <strong>{item.title}</strong>
                {item.meta && <span className="meta">{item.meta}</span>}
              </span>
              {item.status && <StatusBadge status={item.status} />}
            </div>
            {item.progress != null && (
              <div className="dash-progress-bar">
                <ProgressBar value={item.progress} size="small" />
                <span className="dash-progress-value">{item.progress}%</span>
              </div>
            )}
          </div>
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
