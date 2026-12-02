export default function Loading({ text = 'Loading...', fullPage = false, inline = false }) {
  if (inline) {
    return (
      <span className="loading-inline" role="status">
        <span className="spinner spinner-small" aria-hidden="true" />
        {text && <span>{text}</span>}
      </span>
    );
  }
  return (
    <div className={fullPage ? 'loading loading-full' : 'loading'} role="status">
      <span className="spinner" aria-hidden="true" />
      {text && <p>{text}</p>}
    </div>
  );
}
