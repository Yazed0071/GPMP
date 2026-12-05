// ProtectedRoute: guards private pages.
import { useLocale } from '../context/LocaleContext.jsx';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from '../components/common/Loading.jsx';

export default function ProtectedRoute({ roles, children }) {
  const { t } = useLocale();
  const { user, loading, signedOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return <Loading fullPage text={t('Loading GPMP...')} />;
  }

  if (!user) {
    // After a deliberate "Sign out" the page is not remembered, so the next person
    // who signs in starts at the dashboard
    if (signedOut) return <Navigate to="/login" replace />;
    const from = { pathname: location.pathname, search: location.search, hash: location.hash };
    return <Navigate to="/login" replace state={{ from }} />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children ?? <Outlet />;
}
