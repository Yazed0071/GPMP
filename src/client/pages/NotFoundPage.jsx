import { useLocale } from '../context/LocaleContext.jsx';
import PreferenceControls from '../components/layout/PreferenceControls.jsx';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Icon from '../components/common/Icon.jsx';
import { asset } from '../config/demo.js';

export default function NotFoundPage() {
  const { t } = useLocale();
  const { user } = useAuth();
  // Logged-in users go back to their dashboard, visitors to the home page
  const homePath = user ? '/dashboard' : '/';

  return (
    <div className="public-page">
      <div className="public-card not-found">
        <PreferenceControls className="auth-preferences" />
        <img src={asset('logo.jpeg')} alt={t('GPMP logo')} className="not-found-logo" />
        <p className="not-found-code">404</p>
        <h1>{t('Page not found')}</h1>
        <p className="muted">{t('The page you are looking for does not exist or may have been moved.')}</p>
        <Link className="btn btn-primary" to={homePath}>
          <Icon name="home" size={18} /> {user ? t('Back to dashboard') : t('Back to home')}
        </Link>
      </div>
    </div>
  );
}
