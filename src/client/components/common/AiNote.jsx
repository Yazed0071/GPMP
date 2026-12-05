import { useLocale } from '../../context/LocaleContext.jsx';
import Icon from './Icon.jsx';

export default function AiNote({ source, children }) {
  const { t } = useLocale();
  if (!source) return null;
  return (
    <p className={`ai-note ${source === 'ai' ? 'ai-note-ai' : 'ai-note-basic'}`} role="status">
      <Icon name={source === 'ai' ? 'sparkles' : 'info'} size={14} />
      <span>
        {source === 'ai'
          ? t('Suggested by AI - read it and edit before you use it.')
          : t('Basic suggestion from simple rules (the AI is not switched on for this server).')}
        {children ? <> {children}</> : null}
      </span>
    </p>
  );
}
