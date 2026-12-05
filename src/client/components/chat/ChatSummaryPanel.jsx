import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from '../common/Icon.jsx';
import AiNote from '../common/AiNote.jsx';

function List({ title, icon, items, render = (item) => item }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="chat-summary-block">
      <h4>
        <Icon name={icon} size={14} /> {title}
      </h4>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{render(item)}</li>
        ))}
      </ul>
    </div>
  );
}

export default function ChatSummaryPanel({ state, onClose, onRetry }) {
  const { t } = useLocale();
  const { loading, data, error } = state;

  return (
    <section className="chat-summary" aria-label={t('Chat summary')} aria-busy={loading}>
      <header className="chat-summary-head">
        <h3>
          <Icon name="sparkles" size={16} />{' ' + t('Catch me up')}{data && !data.empty && (
            <span className="chat-summary-scope">
              {data.unread > 0 ? t('{value1} unread', { value1: data.unread }) : t('last {value1} messages', { value1: data.messageCount })}
            </span>
          )}
        </h3>
        <div className="chat-summary-actions">
          {!loading && (
            <button type="button" className="btn btn-ghost btn-small" onClick={onRetry}>
              <Icon name="refresh" size={14} />{' ' + t('Refresh')}</button>
          )}
          <button type="button" className="btn btn-ghost btn-icon btn-small" onClick={onClose} aria-label={t('Close the summary')}>
            <Icon name="x" size={16} />
          </button>
        </div>
      </header>

      {loading && (
        <div className="chat-summary-loading" role="status">
          <span className="spinner spinner-small" aria-hidden="true" />{' ' + t('Reading the conversation…')}</div>
      )}
      {error && <p className="field-error">{t(error.message)}</p>}
      {data?.empty && <p className="muted small">{t('There are no messages to summarise yet.')}</p>}

      {data && !data.empty && (
        <div className="chat-summary-body">
          <p className="chat-summary-overview">{data.overview}</p>
          <div className="chat-summary-grid">
            <List title={t('Key points')} icon="star" items={data.keyPoints} />
            <List title={t('Decisions')} icon="check" items={data.decisions} />
            <List
              title={t('Action items')}
              icon="tasks"
              items={data.actionItems}
              render={(item) => (
                <>
                  {item.task}
                  {item.owner && <span className="chat-summary-owner"> - {item.owner}</span>}
                </>
              )}
            />
            <List title={t('Open questions')} icon="info" items={data.openQuestions} />
          </div>
          <AiNote source={data.source} />
        </div>
      )}
    </section>
  );
}
