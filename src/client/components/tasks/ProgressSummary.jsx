import { useLocale } from '../../context/LocaleContext.jsx';
import ProgressRing from '../common/ProgressRing.jsx';
import Icon from '../common/Icon.jsx';
import { plural } from '../../utils/format.js';

export default function ProgressSummary({ progress }) {
  const { t } = useLocale();
  const stats = [
    { label: 'To Do', value: progress.toDo, className: 'task-stat-todo' },
    { label: 'In Progress', value: progress.inProgress, className: 'task-stat-progress' },
    { label: 'Submitted', value: progress.submitted, className: 'task-stat-submitted' },
    { label: 'Completed', value: progress.completed, className: 'task-stat-completed' },
  ];

  return (
    <div className="task-progress">
      <ProgressRing value={progress.percent} size={132} label={t('Completed')} />

      <div className="task-progress-side">
        <div className="task-progress-stats">
          {stats.map((stat) => (
          <div key={stat.label} className={`task-stat ${stat.className}`}>
              <strong>{stat.value}</strong>
            <span>{t(stat.label)}</span>
            </div>
          ))}
        </div>

        <p className="task-progress-note">
          {progress.completed}{' ' + t('of') + ' '}{plural(progress.total, 'task')}{' ' + t('completed')}</p>
        {progress.overdue > 0 && (
          <p className="task-progress-warning">
            <Icon name="alert" size={16} /> {plural(progress.overdue, 'task')}{' ' + t('overdue')}</p>
        )}
      </div>
    </div>
  );
}
