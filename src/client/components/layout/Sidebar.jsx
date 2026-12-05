import { useLocale } from '../../context/LocaleContext.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocketEvent } from '../../context/SocketContext.jsx';
import { canUseChat, navFor } from '../../config/roles.js';
import { getChatUnreadCount } from '../../api/chat.js';
import Icon from '../common/Icon.jsx';
import { asset } from '../../config/demo.js';

// Number of unread chat messages, kept up to date by the live (socket) events
function useChatUnreadCount(enabled) {
  const [count, setCount] = useState(0);

  const load = useCallback(() => {
    if (!enabled) return;
    getChatUnreadCount()
      .then((result) => setCount(result.count))
      .catch(() => {}); // the badge is only a hint, so errors are ignored
  }, [enabled]);

  useEffect(() => {
    load();
  }, [load]);

  useSocketEvent('notification:new', (notification) => {
    if (notification.type === 'Message') load();
  });
  useSocketEvent('notification:updated', load); // a collapsed chat notification changed
  useSocketEvent('notification:sync', load); // something was read or deleted
  useSocketEvent('connect', load); // re-check after a reconnect

  return count;
}

export default function Sidebar({ open, onClose }) {
  const { t } = useLocale();
  const { user } = useAuth();
  const sections = navFor(user.role);
  const { pathname } = useLocation();
  const closeButtonRef = useRef(null);
  const chatUnread = useChatUnreadCount(canUseChat(user.role));

  // When the drawer opens, move keyboard focus into it
  useEffect(() => {
    if (open) closeButtonRef.current?.focus();
  }, [open]);

  return (
    <>
      {/* Dark layer behind the drawer on small screens; clicking it closes the menu */}
      <div className={open ? 'sidebar-overlay show' : 'sidebar-overlay'} onClick={onClose} />

      <aside className={open ? 'sidebar open' : 'sidebar'} aria-label={t('Main menu')}>
        <div className="sidebar-brand">
          <img src={asset('logo.jpeg')} alt={t('GPMP logo')} className="sidebar-logo" />
          <div className="sidebar-brand-text">
            <strong>GPMP</strong>
            <span>{t('Al-Yamamah University')}</span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="sidebar-close"
            onClick={onClose}
            aria-label={t('Close menu')}
          >
            <Icon name="x" size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {sections.map((section) => {
            const Section = section.collapsible ? 'details' : 'div';
            const active = section.items.some(item => pathname.startsWith(item.to));
            return (
            <Section key={section.section} className="sidebar-section" {...(section.collapsible ? { open: active || undefined } : {})}>
              {section.collapsible ? <summary className="sidebar-section-label">{t(section.section)}</summary>
                : section.section !== 'Main' && <p className="sidebar-section-label">{t(section.section)}</p>}
              {section.items.map((item) => (
                // NavLink adds the "active" class when this link matches the current page
                <NavLink key={item.to} to={item.to} className="sidebar-link" onClick={onClose}>
                  <Icon name={item.icon} size={18} />
                  <span>{t(item.label)}</span>
                  {item.to === '/chat' && chatUnread > 0 && (
                    <span className="sidebar-badge" aria-label={t('{value1} unread messages', { value1: chatUnread })}>
                      {chatUnread > 99 ? '99+' : chatUnread}
                    </span>
                  )}
                </NavLink>
              ))}
            </Section>
          );})}
        </nav>
      </aside>
    </>
  );
}
