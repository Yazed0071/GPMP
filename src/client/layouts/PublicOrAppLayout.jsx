import { useLocale } from '../context/LocaleContext.jsx';
import PreferenceControls from '../components/layout/PreferenceControls.jsx';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import MainLayout from './MainLayout.jsx';
import Loading from '../components/common/Loading.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import '../styles/auth.css';
import { asset } from '../config/demo.js';

function PublicLayout() {
  const { t } = useLocale();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="auth-landing public-frame">
      <a href="#public-content" className="skip-link">{t('Skip to content')}</a>
      <header className="auth-topbar">
        <div className="auth-container auth-topbar-inner">
          <Link to="/" className="auth-logo" aria-label={t('GPMP home page')}>
            <img src={asset('logo.jpeg')} alt="" />
            <span>
              <strong>GPMP</strong>
              <small>{t('Al-Yamamah University')}</small>
            </span>
          </Link>
          <nav className="auth-topnav" aria-label={t('Public pages')}>
            <Link to="/" className="auth-topnav-link">{t('Home')}</Link>
            <Link to="/posters" className="auth-topnav-link" aria-current={pathname === '/posters' ? 'page' : undefined}>{t('Posters')}</Link>
            <PreferenceControls />
            <Link to="/login" state={{ from: { pathname } }} className="btn btn-primary btn-small">{t('Sign in')}</Link>
          </nav>
        </div>
      </header>
      <main id="public-content" className="auth-container public-frame-main">
        <Outlet />
      </main>
      <footer className="auth-landing-footer">
        <div className="auth-container auth-landing-footer-inner">
          <span className="auth-landing-footer-brand">
            <img src={asset('logo.jpeg')} alt="" />{t('GPMP - Graduation Project Management Platform')}</span>
          <span>{t('Al-Yamamah University')}</span>
        </div>
      </footer>
    </div>
  );
}

export default function PublicOrAppLayout() {
  const { t } = useLocale();
  const { user, loading } = useAuth();
  if (loading) return <Loading fullPage text={t('Loading GPMP...')} />;
  return user ? <MainLayout /> : <PublicLayout />;
}
