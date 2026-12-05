import { useLocale } from '../../context/LocaleContext.jsx';
import { useState } from 'react';
import Icon from '../common/Icon.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { updateTaskStatus } from '../../api/tasks.js';

const ICONS = { 'To Do': 'clock', 'In Progress': 'refresh', Completed: 'check' };

export default function TaskStatusControl({ task, onChanged }) {
  const { t } = useLocale();
  const toast = useToast();
  const [saving, setSaving] = useState(null); // the status being saved, or null

  async function changeStatus(status) {
    setSaving(status);
    try {
      const updated = await updateTaskStatus(task.id, status);
      toast.success(t('Task moved to "{value1}"', { value1: t(status) }));
      onChanged?.(updated);
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="stack-sm">
      <div className="task-status-options" role="group" aria-label={t('Change the task status')}>
        {task.permissions.allowedStatuses.map((status) => {
          const current = task.status === status;
          return (
            <button
              key={status}
              type="button"
              className={current ? 'btn btn-small task-status-option active' : 'btn btn-small task-status-option'}
              aria-pressed={current}
              disabled={current || saving !== null}
              onClick={() => changeStatus(status)}
            >
              <Icon name={ICONS[status]} size={16} />
              {saving === status ? t('Saving...') : t(status)}
            </button>
          );
        })}
      </div>
      {task.status === 'Submitted' && task.permissions.canGiveFeedback && (
        <p className="field-hint">{t('Review the latest submission below: approving it completes the task automatically.')}</p>
      )}
    </div>
  );
}
