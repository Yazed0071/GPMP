import { useLocale } from '../../context/LocaleContext.jsx';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export default function PageHeader({ title, subtitle, actions, backTo, backLabel = 'Back' }) {
  const { t } = useLocale();
  return (
    <div className="page-header">
      <div className="page-header-text">
        {backTo && (
          <Link to={backTo} className="page-header-back">
            <Icon name="arrowLeft" size={16} /> {t(backLabel)}
          </Link>
        )}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </div>
  );
}
