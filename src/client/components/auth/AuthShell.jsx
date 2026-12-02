// AuthShell: the frame of the sign-in and password pages.
import { Link } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import '../../styles/auth.css';
import { asset } from '../../config/demo.js';

const HIGHLIGHTS = [
  { icon: 'chat', text: 'Chat with your team and supervisor' },
  { icon: 'calendar', text: 'Deadlines, meetings and reminders' },
  { icon: 'trendingUp', text: 'Tasks, milestones and progress' },
];

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="auth-shell">
      <aside className="auth-brand">
        <Link to="/" className="auth-logo" aria-label="GPMP home page">
          <img src={asset('logo.jpeg')} alt="" />
          <span>
            <strong>GPMP</strong>
            <small>Al-Yamamah University</small>
          </span>
        </Link>

        <div className="auth-brand-body">
          <h2>
            Manage your graduation project with <em>confidence</em>
          </h2>
          <p>One platform for students, supervisors, examiners and administrators.</p>
          <ul className="auth-brand-points">
            {HIGHLIGHTS.map((item) => (
              <li key={item.icon}>
                <span className="auth-glass-icon">
                  <Icon name={item.icon} size={18} />
                </span>
                {item.text}
              </li>
            ))}
          </ul>
        </div>

        <p className="auth-brand-footer">Graduation Project Management Platform</p>
      </aside>

      <main className="auth-main">
        <div className="auth-panel">
          <h1 className="auth-title">{title}</h1>
          {subtitle && <p className="auth-subtitle">{subtitle}</p>}
          {children}
          {footer && <div className="auth-footer">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
