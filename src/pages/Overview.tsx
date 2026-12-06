import { useEffect, useState } from 'react';
import { FluxMascot } from '../components/FluxMascot';
import { StatCard } from '../components/StatCard';
import { EmptyState } from '../components/EmptyState';
import { useI18n } from '../i18n/I18nContext';
import { listMedia } from '../services/library/library';
import type { MediaItem } from '../services/library/types';
import type { PageId } from '../config/nav';

export function Overview({ showMascot, onHideMascot, onNavigate }: { showMascot: boolean; onHideMascot: () => void; onNavigate: (p: PageId) => void }) {
  const { t, locale } = useI18n();
  const [videos, setVideos] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    listMedia().then((items) => {
      if (active) setVideos(items.filter((item) => item.kind === 'video').sort((a, b) => b.importedAt.localeCompare(a.importedAt)));
    }).catch(() => { if (active) setVideos([]); }).finally(() => { if (active) setLoading(false); });
    const refresh = () => { listMedia().then((items) => active && setVideos(items.filter((item) => item.kind === 'video').sort((a, b) => b.importedAt.localeCompare(a.importedAt)))).catch(() => undefined); };
    window.addEventListener('xflux:library-updated', refresh);
    return () => { active = false; window.removeEventListener('xflux:library-updated', refresh); };
  }, []);
  const pending = videos.filter((item) => !item.reviewStatus || item.reviewStatus === 'pending').length;
  const approved = videos.filter((item) => item.reviewStatus === 'approved').length;
  const prepared = videos.filter((item) => item.reviewStatus === 'approved' && item.productName?.trim() && item.platformTargets?.length).length;

  return (
    <div className="stack">
      {showMascot && (
        <section className="card welcome">
          <FluxMascot />
          <div className="welcome-text">
            <p className="bubble">{t('ov.libraryIntro')}</p>
            <small className="muted">{t('ov.aiOptional')}</small>
            <div><button className="btn ghost" onClick={onHideMascot}>{t('flux.hide')}</button></div>
          </div>
        </section>
      )}
      <section className="grid stats">
        <StatCard label={t('ov.totalVideos')} value={loading ? '—' : videos.length} />
        <StatCard label={t('ov.pendingReview')} value={loading ? '—' : pending} />
        <StatCard label={t('ov.approved')} value={loading ? '—' : approved} />
        <StatCard label={t('ov.ready')} value={loading ? '—' : prepared} />
      </section>
      <section className="card stack">
        <div className="toolbar-inline">
          <h2>{t('ov.recentVideos')}</h2>
          <button className="btn" onClick={() => onNavigate('library')}>{t('ov.importCall')}</button>
        </div>
        {loading ? <p className="muted">...</p> : videos.length === 0 ? (
          <EmptyState title={t('ov.noVideos')} description={t('mod.library')} />
        ) : (
          <ul className="list">
            {videos.slice(0, 6).map((item) => (
              <li key={item.id}>
                <span><strong>{item.name}</strong><small className="muted"> · {item.productName || t('ov.productNotIdentified')}</small></span>
                <span className="muted">{new Date(item.importedAt).toLocaleDateString(locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
