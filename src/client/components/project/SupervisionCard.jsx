import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Card from '../common/Card.jsx';
import Avatar from '../common/Avatar.jsx';
import Icon from '../common/Icon.jsx';

// One row: avatar + role + name + contact details, or an empty placeholder
function PersonRow({ role, person, emptyText, action }) {
  const { t } = useLocale();
  return (
    <li>
      {person ? (
        <Avatar name={person.name} />
      ) : (
        <span className="proj-empty-avatar">
          <Icon name="user" size={16} />
        </span>
      )}
      <div className="proj-person">
        <span className="proj-role-label">{t(role)}</span>
        {person ? (
          <>
            <strong>{person.name}</strong>
            <div className="meta">
              {person.department && <span>{person.department}</span>}
              <a href={`mailto:${person.email}`} className="truncate">
                {person.email}
              </a>
            </div>
          </>
        ) : (
          <span className="muted small">{emptyText}</span>
        )}
      </div>
      {action}
    </li>
  );
}

export default function SupervisionCard({ supervisor, examiners, canChooseSupervisor = false }) {
  const { t } = useLocale();
  const requestLink = canChooseSupervisor && !supervisor ? (
    <Link to="/supervisors" className="btn btn-primary btn-small">{t('Requests')}</Link>
  ) : null;

  return (
    <Card title={t('Supervision')} icon="supervisor" iconColor="teal" flush>
      <ul className="list">
        <PersonRow
          role="Supervisor"
          person={supervisor}
          emptyText={t('The administrator assigns a supervisor before your group can submit a proposal.')}
          action={requestLink}
        />
        {examiners.length ? examiners.map((examiner) => (
          <PersonRow key={examiner.id} role="Examiner" person={examiner} />
        )) : (
          <PersonRow role="Examiners" emptyText={t('The administrator has yet to assign examiners.')} />
        )}
      </ul>
    </Card>
  );
}
