import Icon from './Icon.jsx';

export default function Card({
  title,
  subtitle,
  icon,
  iconColor = 'teal',
  actions,
  flush = false,
  className = '',
  children,
  ...rest
}) {
  const hasHeader = title || subtitle || actions || icon;

  return (
    <section className={`card ${className}`.trim()} {...rest}>
      {hasHeader && (
        <div className="card-header">
          {icon && (
            <span className={`icon-tile tile-${iconColor}`}>
              <Icon name={icon} size={18} />
            </span>
          )}
          <div className="card-heading">
            {title && <h2 className="card-title">{title}</h2>}
            {subtitle && <p className="card-subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </div>
      )}
      <div className={flush ? 'card-body card-body-flush' : 'card-body'}>{children}</div>
    </section>
  );
}
