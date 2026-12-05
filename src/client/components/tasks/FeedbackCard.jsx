import { useLocale } from '../../context/LocaleContext.jsx';
import Avatar from '../common/Avatar.jsx';
import Icon from '../common/Icon.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import { formatDateTime } from '../../utils/format.js';

export default function FeedbackCard({ feedback, canEdit = false, onEdit }) {
  const { locale, t } = useLocale();
  const approved = feedback.decision === 'Approved';
  const author = feedback.givenBy?.name || 'Former user';

  return (
    <article className={approved ? 'task-feedback' : 'task-feedback task-feedback-revision'}>
      <header className="task-feedback-header">
        <Avatar name={author} size="small" />
        <div className="task-feedback-author">
          <strong>{author}</strong>
          <span className="tiny muted">
            {formatDateTime(feedback.createdAt, locale)}
            {feedback.isEdited && t('· edited')}
          </span>
        </div>
        <StatusBadge status={feedback.decision} dot />
        {canEdit && (
          <button type="button" className="btn btn-ghost btn-small" onClick={onEdit}>
            <Icon name="edit" size={14} />{' ' + t('Edit')}</button>
        )}
      </header>

      {(feedback.strengths || feedback.improvements) && (
        <div className="task-feedback-sections">
          {feedback.strengths && (
            <section className="task-feedback-section task-feedback-strengths">
              <h4>
                <Icon name="star" size={14} />{' ' + t('Strengths')}</h4>
              <p>{feedback.strengths}</p>
            </section>
          )}
          {feedback.improvements && (
            <section className="task-feedback-section task-feedback-improvements">
              <h4>
                <Icon name="trendingUp" size={14} />{' ' + t('Improvements')}</h4>
              <p>{feedback.improvements}</p>
            </section>
          )}
        </div>
      )}

      <section className="task-feedback-section">
        <h4>
          <Icon name="chat" size={14} />{' ' + t('Comments')}</h4>
        <p>{feedback.comments}</p>
      </section>
    </article>
  );
}
