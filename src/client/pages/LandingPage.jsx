import { useLocale } from '../context/LocaleContext.jsx';
import PreferenceControls from '../components/layout/PreferenceControls.jsx';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { getPosters } from '../api/posters.js';
import { useAuth } from '../context/AuthContext.jsx';
import Icon from '../components/common/Icon.jsx';
import '../styles/auth.css';
import '../styles/posters.css';
import { asset } from '../config/demo.js';

// "Latest posters": up to 4 posters from the public wall (the section hides when there are none)
function LatestPosters() {
  const { t } = useLocale();
  const [posters, setPosters] = useState([]);
  useEffect(() => {
    let active = true;
    getPosters()
      .then((data) => active && setPosters(data.posters.slice(0, 4)))
      .catch(() => {}); // the home page works fine without this section
    return () => {
      active = false;
    };
  }, []);

  if (posters.length === 0) return null;
  return (
    <section id="posters" className="auth-section" aria-labelledby="posters-title">
      <div className="auth-container">
        <div className="auth-section-head">
          <p className="auth-eyebrow">{t('Project posters')}</p>
          <h2 id="posters-title">{t('See what our teams are building')}</h2>
          <p>{t('Every graduation project team can post its poster. The wall is open to everyone.')}</p>
        </div>
        <div className="posters-preview">
          {posters.map((poster) => (
            <Link key={poster.id} to="/posters" className="posters-preview-item">
              <img src={poster.imageUrl} alt="" loading="lazy" />
              <span>{poster.title}</span>
            </Link>
          ))}
        </div>
        <p className="posters-preview-more">
          <Link to="/posters" className="btn btn-secondary">{t('Browse all posters') + ' '}<Icon name="arrowRight" size={16} />
          </Link>
        </p>
      </div>
    </section>
  );
}

// Who uses GPMP (shown under the hero)
const ROLES = [
  { icon: 'project', title: 'Students', text: 'Plan tasks, submit work and track progress' },
  { icon: 'supervisor', title: 'Supervisors', text: 'Guide groups, give feedback, take attendance' },
  { icon: 'proposal', title: 'Examiners', text: 'Review proposals and presentations' },
  { icon: 'shield', title: 'Administrators', text: 'Manage users, groups and academic dates' },
];

// The main features (the "Learn more" section)
const FEATURES = [
  {
    icon: 'project',
    color: 'teal',
    title: 'Project management',
    text: 'Create your project, request a supervisor and follow your proposal from submission to approval.',
  },
  {
    icon: 'chat',
    color: 'blue',
    title: 'Group chat',
    text: 'Talk with your supervisor in the group chat or with your team in the private students-only channel.',
  },
  {
    icon: 'calendar',
    color: 'purple',
    title: 'Calendar & deadlines',
    text: 'Meetings, presentations and academic dates in one calendar, with automatic reminders.',
  },
  {
    icon: 'megaphone',
    color: 'amber',
    title: 'Announcements',
    text: 'Stay up to date with news from the administration and from your supervisor.',
  },
  {
    icon: 'document',
    color: 'orange',
    title: 'Documents',
    text: 'Upload, version and download project documents safely in one shared place.',
  },
  {
    icon: 'trendingUp',
    color: 'green',
    title: 'Progress tracking',
    text: 'Tasks, milestones and structured feedback show exactly how far the project has come.',
  },
  {
    icon: 'trophy',
    color: 'navy',
    title: 'Projects showcase',
    text: 'Explore archived projects and showcase videos from previous years for inspiration.',
  },
  {
    icon: 'image',
    color: 'teal',
    title: 'Public project posters',
    text: 'Every team can post its project poster on a public wall that anyone can browse.',
  },
  {
    icon: 'sparkles',
    color: 'purple',
    title: 'AI assistance',
    text: 'Catch up on long chats in seconds and get first drafts of feedback and poster descriptions.',
  },
  {
    icon: 'lock',
    color: 'red',
    title: 'Secure by role',
    text: 'Everyone signs in securely and only sees what their role and their groups allow.',
  },
];

const STEPS = [
  {
    title: 'Sign in',
    text: 'Use the university account your administrator created for you.',
  },
  {
    title: 'Set up your project',
    text: 'Join your group, choose an available supervisor and submit your proposal.',
  },
  {
    title: 'Work, submit, improve',
    text: 'Complete tasks, upload deliverables and get feedback until the final presentation.',
  },
];

// Example progress in the decorative dashboard preview
const PREVIEW_ROWS = [
  { label: 'Proposal approved', value: 100 },
  { label: 'Chapter 2 - Literature Review', value: 100 },
  { label: 'Chapter 3 - System Design', value: 52 },
  { label: 'Overall project progress', value: 67 },
];

// The current academic year, e.g. "2026–2027" (a new year starts in August)
function academicYear() {
  const today = new Date();
  const year = today.getFullYear();
  return today.getMonth() >= 7 ? `${year}–${year + 1}` : `${year - 1}–${year}`;
}

// Smoothly scrolls to a section (instantly for people who prefer less motion)
function scrollToSection(id) {
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
}

export default function LandingPage() {
  const { t } = useLocale();
  const { user } = useAuth();

  // "Sign in" for visitors, "Go to dashboard" for people who are already signed in
  const mainAction = user ? (
    <Link to="/dashboard" className="btn btn-primary btn-large auth-cta">{t('Go to dashboard') + ' '}<Icon name="arrowRight" size={18} />
    </Link>
  ) : (
    <Link to="/login" className="btn btn-primary btn-large auth-cta">{t('Sign in') + ' '}<Icon name="arrowRight" size={18} />
    </Link>
  );

  return (
    <div className="auth-landing">
      <header className="auth-topbar">
        <div className="auth-container auth-topbar-inner">
          <Link to="/" className="auth-logo" aria-label={t('GPMP home page')}>
            <img src={asset('logo.jpeg')} alt="" />
            <span>
              <strong>GPMP</strong>
              <small>{t('Al-Yamamah University')}</small>
            </span>
          </Link>
          <nav className="auth-topnav" aria-label={t('Home page sections')}>
            <button type="button" className="auth-topnav-link" onClick={() => scrollToSection('features')}>{t('Features')}</button>
            <button type="button" className="auth-topnav-link" onClick={() => scrollToSection('how-it-works')}>{t('How it works')}</button>
            <Link to="/posters" className="auth-topnav-link">{t('Posters')}</Link>
            <PreferenceControls />
            <Link to={user ? '/dashboard' : '/login'} className="btn btn-primary btn-small">
              {user ? t('My workspace') : t('Sign in')}
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="auth-hero">
          <div className="auth-container auth-hero-inner">
            <div>
              <span className="auth-pill">
                <span className="auth-pill-dot" aria-hidden="true" />{t('Al-Yamamah University ·') + ' '}{academicYear()}
              </span>
              <h1>{t('Manage Your') + ' '}<span>{t('Graduation Project')}</span>{' ' + t('with Confidence')}</h1>
              <p className="auth-hero-lead">{t('One platform for students, supervisors, examiners and administrators. Communication, scheduling, document management and progress tracking - all in one organized space.')}</p>
              <div className="auth-hero-actions">
                {mainAction}
                <button
                  type="button"
                  className="btn btn-large auth-btn-outline"
                  onClick={() => scrollToSection('features')}
                >{t('Learn more') + ' '}<Icon name="chevronDown" size={18} />
                </button>
              </div>
              {user && (
                <p className="auth-hero-signed">
                  <Icon name="check" size={16} />{' ' + t('Signed in as') + ' '}<strong>{user.name}</strong>
                </p>
              )}
            </div>

            {/* Decorative preview of a project dashboard (hidden from screen readers) */}
            <div className="auth-preview" aria-hidden="true">
              <div className="auth-preview-head">
                <img src={asset('logo.jpeg')} alt="" />
                <div>
                  <strong>{t('Your Project Dashboard')}</strong>
                  <span>{t('Student · Graduation Project 2')}</span>
                </div>
              </div>
              {PREVIEW_ROWS.map((row) => (
                <div key={row.label} className="auth-preview-row">
                  <div className="auth-preview-label">
                    <span>{t(row.label)}</span>
                    <b>{row.value}%</b>
                  </div>
                  <div className="auth-preview-bar">
                    <span style={{ width: `${row.value}%` }} />
                  </div>
                </div>
              ))}
              <div className="auth-preview-chips">
                <span>
                  <Icon name="chat" size={14} />{' ' + t('Group Chat')}</span>
                <span>
                  <Icon name="calendar" size={14} />{' ' + t('Calendar')}</span>
                <span>
                  <Icon name="folder" size={14} />{' ' + t('Docs')}</span>
              </div>
            </div>
          </div>

          <div className="auth-container">
            <ul className="auth-roles">
              {ROLES.map((role) => (
                <li key={role.title}>
                  <span className="auth-glass-icon">
                    <Icon name={role.icon} size={20} />
                  </span>
                  <div className="auth-roles-text">
                    <strong>{t(role.title)}</strong>
                    <span>{t(role.text)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="features" className="auth-section" aria-labelledby="features-title">
          <div className="auth-container">
            <div className="auth-section-head">
              <p className="auth-eyebrow">{t('Features')}</p>
              <h2 id="features-title">{t('Everything your graduation project needs')}</h2>
              <p>{t('From the first proposal to the final presentation, GPMP keeps your team, your supervisor and your examiners on the same page.')}</p>
            </div>
            <div className="auth-features">
              {FEATURES.map((feature) => (
                <article key={feature.title} className="auth-feature">
                  <span className={`icon-tile tile-${feature.color}`}>
                    <Icon name={feature.icon} size={22} />
                  </span>
                  <h3>{t(feature.title)}</h3>
                  <p>{t(feature.text)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="auth-section auth-section-alt" aria-labelledby="steps-title">
          <div className="auth-container">
            <div className="auth-section-head">
              <p className="auth-eyebrow">{t('How it works')}</p>
              <h2 id="steps-title">{t('Three steps to a well-organized project')}</h2>
            </div>
            <ol className="auth-steps">
              {STEPS.map((step, index) => (
                <li key={step.title} className="auth-step">
                  <span className="auth-step-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3>{t(step.title)}</h3>
                  <p>{t(step.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <LatestPosters />

        <section className="auth-cta-band">
          <div className="auth-container">
            <h2>{t('Ready to work on your graduation project?')}</h2>
            <p>{t('Sign in with your university account to open your personal workspace.')}</p>
            {mainAction}
          </div>
        </section>
      </main>

      <footer className="auth-landing-footer">
        <div className="auth-container auth-landing-footer-inner">
          <span className="auth-landing-footer-brand">
            <img src={asset('logo.jpeg')} alt="" />{t('GPMP - Graduation Project Management Platform')}</span>
          <span>{t('Al-Yamamah University ·') + ' '}{academicYear()}</span>
        </div>
      </footer>
    </div>
  );
}
