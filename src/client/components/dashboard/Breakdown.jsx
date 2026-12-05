import { useLocale } from '../../context/LocaleContext.jsx';
export default function Breakdown({ title, counts }) {
  const { t } = useLocale();
  return (
    <div className="dash-breakdown">
      <h3>{title}</h3>
      <dl>
        {Object.entries(counts).map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
