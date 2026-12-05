import { useLocale } from '../../context/LocaleContext.jsx';
import Avatar from '../common/Avatar.jsx';
import ConfirmButton from '../common/ConfirmButton.jsx';
import ProgressBar from '../common/ProgressBar.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import Icon from '../common/Icon.jsx';

export default function SupervisorCard({ supervisor, canRequest, replacesRequest, onRequest }) {
  const { t } = useLocale();
  const { currentGroups, numberOfGroups } = supervisor;
  const percent = numberOfGroups > 0 ? (currentGroups / numberOfGroups) * 100 : 100;

  let availability = 'Available';
  if (!supervisor.isAvailable) availability = 'Unavailable';
  else if (!supervisor.hasCapacity) availability = 'Full';

  const classes = ['proj-sup-card'];
  if (supervisor.isCurrent) classes.push('is-current');
  else if (canRequest && !supervisor.canBeChosen && !supervisor.isRequested) classes.push('is-disabled');

  return (
    <article className={classes.join(' ')}>
      <Avatar name={supervisor.name} size="large" />
      <h3>{supervisor.name}</h3>
      <p className="proj-sup-dept">{supervisor.department || t('Department not set')}</p>
      <a href={`mailto:${supervisor.email}`} className="small">
        {supervisor.email}
      </a>

      <div className="proj-sup-badges">
        {supervisor.isCurrent && <StatusBadge status="Active">{t('Your supervisor')}</StatusBadge>}
        {supervisor.isRequested && <StatusBadge status="Pending Supervisor">{t('Request pending')}</StatusBadge>}
        <StatusBadge status={availability} dot />
      </div>

      <div className="proj-sup-capacity">
        <ProgressBar
          value={percent}
          size="small"
          color={supervisor.hasCapacity ? 'teal' : 'amber'}
          label={t('{value1} / {value2} groups', { value1: currentGroups, value2: numberOfGroups })}
        />
      </div>

      {supervisor.isCurrent && (
        <span className="proj-sup-current">
          <Icon name="check" size={16} />{' ' + t('Current supervisor')}</span>
      )}
      {canRequest && supervisor.canBeChosen && !supervisor.isCurrent && !supervisor.isRequested && (
        <ConfirmButton
          className="btn btn-primary"
          danger={false}
          title={replacesRequest ? t('Replace your group’s request?') : t('Request this supervisor?')}
          message={replacesRequest
            ? t('{value1} will replace your group’s pending choice for administrator review.', { value1: supervisor.name })
            : t('Your request for {value1} will be sent to the administrator for review.', { value1: supervisor.name })}
          confirmLabel={t('Send request')}
          onConfirm={onRequest}
        >{t('Request')}</ConfirmButton>
      )}
    </article>
  );
}
