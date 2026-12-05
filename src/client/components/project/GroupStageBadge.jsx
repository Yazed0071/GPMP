import { useLocale } from '../../context/LocaleContext.jsx';

export default function GroupStageBadge({ stage }) {
  const { t } = useLocale();
  const label = stage || t('Not set');

  return (
    <span className={`badge badge-${stage ? 'navy' : 'gray'}`} title={`${t('Project stage')}: ${label}`}>
      {label}
    </span>
  );
}
