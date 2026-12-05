import { useLocale } from '../../context/LocaleContext.jsx';
import Loading from '../common/Loading.jsx';
import ErrorMessage from '../common/ErrorMessage.jsx';
import { useBlobUrl } from '../../hooks/useBlobUrl.js';
import { showcaseVideoPath } from '../../api/showcase.js';

export default function ShowcaseVideo({ projectId, title }) {
  const { t } = useLocale();
  const { url, loading, error } = useBlobUrl(showcaseVideoPath(projectId));

  if (loading) {
    return (
      <div className="show-video-placeholder">
        <Loading text={t('Loading video...')} />
      </div>
    );
  }
  if (error) return <ErrorMessage error={error} title={t('The video could not be loaded')} />;

  return (
    <video className="show-video" src={url} controls preload="metadata" aria-label={t('Showcase video: {value1}', { value1: title })}>{t('Your browser cannot play this video.')}</video>
  );
}
