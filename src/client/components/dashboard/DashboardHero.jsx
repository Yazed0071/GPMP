import { Link } from 'react-router-dom';

// "Good morning" / "Good afternoon" / "Good evening", by the user's local time
function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// "Sara Alqahtani" -> "Sara", "Dr. Ahmed Alotaibi" -> "Dr. Ahmed"
function shortName(name = '') {
  const parts = String(name).trim().split(/\s+/);
  if (parts.length > 1 && /^(dr|prof)\.?$/i.test(parts[0])) return `${parts[0]} ${parts[1]}`;
  return parts[0] || '';
}

export default function DashboardHero({ name, message, tileValue, tileLabel, tileTo }) {
  const hasTile = tileValue !== undefined && tileValue !== null;
  const tile = (
    <>
      <strong>{tileValue}</strong>
      <span>{tileLabel}</span>
    </>
  );

  return (
    <section className="hero dash-hero">
      <div className="dash-hero-text">
        <h1>
          {greeting()}, {shortName(name)} <span aria-hidden="true">👋</span>
        </h1>
        <p>{message}</p>
      </div>

      {hasTile &&
        (tileTo ? (
          <Link to={tileTo} className="dash-hero-tile">
            {tile}
          </Link>
        ) : (
          <div className="dash-hero-tile">{tile}</div>
        ))}
    </section>
  );
}
