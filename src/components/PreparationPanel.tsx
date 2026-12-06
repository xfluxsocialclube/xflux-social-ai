import { useEffect, useState } from 'react';
import { dbPut } from '../services/db';
import { listCategories, listMedia } from '../services/library/library';
import { readLibraryFile } from '../services/library/fsStore';
import { exportApprovedVideos } from '../services/library/exportPrepared';
import { chooseExportFolder, hasExportFolder } from '../services/library/exportStore';
import { analyzeVideoForPreparation } from '../services/library/analyzeVideo';
import type { Category, MediaItem } from '../services/library/types';

type Platform = NonNullable<MediaItem['platformTargets']>[number];
const platforms: { id: Platform; label: string }[] = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'shopee', label: 'Shopee' },
];

export function PreparationPanel() {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<MediaItem | null>(null);
  const [saved, setSaved] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisMessage, setAnalysisMessage] = useState('');
  const [exportFolderReady, setExportFolderReady] = useState(false);
  const [visibleFacts, setVisibleFacts] = useState<string[]>([]);

  const refresh = async () => {
    const [allMedia, allCategories] = await Promise.all([listMedia(), listCategories()]);
    const videos = allMedia.filter((item) => item.kind === 'video');
    setCategories(allCategories);
    videos.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
    setItems(videos);
    if (!selectedId && videos.length) setSelectedId(videos[0].id);
    const current = videos.find((item) => item.id === selectedId) ?? videos[0];
    if (current) setDraft(current);
  };

  useEffect(() => {
    void refresh();
    hasExportFolder().then(setExportFolderReady).catch(() => setExportFolderReady(false));
  }, []);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!draft) { setPreviewUrl(null); return; }
    readLibraryFile(draft.path).then((file) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(file);
      setPreviewUrl(objectUrl);
    }).catch(() => { if (active) setPreviewUrl(null); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [draft?.id, draft?.path]);

  useEffect(() => {
    const reload = () => { void refresh(); };
    window.addEventListener('xflux:library-updated', reload);
    return () => window.removeEventListener('xflux:library-updated', reload);
  }, [selectedId]);

  const update = <K extends keyof MediaItem,>(key: K, value: MediaItem[K]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
    setSaved(false);
  };

  const save = async () => {
    if (!draft) return;
    await dbPut('media', draft);
    setItems((current) => current.map((item) => item.id === draft.id ? draft : item));
    setSaved(true);
  };

  const chooseDestination = async () => {
    try {
      const selected = await chooseExportFolder();
      if (selected) setExportFolderReady(true);
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : 'Não foi possível selecionar a pasta de destino.');
    }
  };

  const exportApproved = async () => {
    setExporting(true);
    setExportMessage('');
    try {
      const latestItems = draft ? items.map((item) => item.id === draft.id ? draft : item) : items;
      if (draft) await dbPut('media', draft);
      const result = await exportApprovedVideos(latestItems);
      const details = result.errors.length ? ` Erros: ${result.errors.join(' | ')}` : '';
      setExportMessage(`${result.exported} cópias exportadas; ${result.skipped} vídeos ignorados.${details}`);
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : 'Não foi possível exportar os vídeos.');
    } finally { setExporting(false); }
  };

  const analyze = async () => {
    if (!draft) return;
    setAnalyzing(true);
    setAnalysisMessage('');
    setVisibleFacts([]);
    try {
      const file = await readLibraryFile(draft.path);
      const suggestion = await analyzeVideoForPreparation(draft, file);
      const matchedCategory = categories.find((category) => category.name.toLocaleLowerCase() === suggestion.categoryName.toLocaleLowerCase());
      const updated: MediaItem = {
        ...draft,
        productName: draft.productName?.trim() || suggestion.productName,
        categoryId: draft.categoryId || matchedCategory?.id || null,
        caption: draft.caption?.trim() || suggestion.caption,
        hashtags: draft.hashtags?.trim() || suggestion.hashtags,
        platformTargets: draft.platformTargets?.length ? draft.platformTargets : suggestion.platformTargets,
      };
      setDraft(updated);
      setVisibleFacts(suggestion.visibleFacts);
      setAnalysisMessage('Sugestões preenchidas nos campos vazios. Confira os quadros e revise tudo antes de aprovar.');
      setSaved(false);
    } catch (error) {
      setAnalysisMessage(error instanceof Error ? error.message : 'Não foi possível analisar este vídeo.');
    } finally {
      setAnalyzing(false);
    }
  };

  const choose = (id: string) => {
    setSelectedId(id);
    setDraft(items.find((item) => item.id === id) ?? null);
    setSaved(false);
  };

  if (!items.length) return (
    <section className="card stack">
      <h2>Preparar vídeos</h2>
      <p className="muted">Importe seus vídeos na Biblioteca para começar a organizar produtos, plataformas e legendas.</p>
    </section>
  );

  return (
    <section className="card stack">
      <div>
        <h2>Preparar vídeos</h2>
        <p className="muted">Organize as informações e revise cada vídeo. O XFLUX só copia os vídeos aprovados para a pasta local; não publica nem envia à nuvem.</p>
      </div>
      <div className="toolbar-inline">
        <button className="btn ghost" onClick={() => void chooseDestination()}>Escolher pasta de destino</button>
        <button className="btn" disabled={!exportFolderReady || exporting || !(draft?.reviewStatus === 'approved' && draft.productName?.trim() && draft.platformTargets?.length) && !items.some((item) => item.reviewStatus === 'approved' && item.productName?.trim() && item.platformTargets?.length)} onClick={() => void exportApproved()}>{exporting ? 'Organizando...' : 'Exportar vídeos aprovados'}</button>
        <span className="muted">{exportFolderReady ? 'Destino selecionado. Se for uma pasta sincronizada do Google Drive ou OneDrive, o aplicativo oficial da nuvem fará a sincronização.' : 'Escolha uma pasta local ou uma pasta já sincronizada pelo Google Drive/OneDrive.'}</span>
      </div>
      {exportMessage && <p className="muted" role="status">{exportMessage}</p>}
      <label className="stack">
        <strong>Vídeo da biblioteca</strong>
        <select value={draft?.id ?? ''} onChange={(event) => choose(event.target.value)}>
          {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {draft && <>
        <div className="preview">
          {previewUrl ? <video src={previewUrl} controls preload="metadata" /> : <p className="muted">Prévia indisponível para este arquivo.</p>}
        </div>
        <div className="toolbar-inline">
          <button className="btn" disabled={analyzing} onClick={() => void analyze()}>{analyzing ? 'Analisando quadros...' : 'Analisar com IA local'}</button>
          <span className="muted">Usa o Ollama configurado e um modelo com visão.</span>
        </div>
        {analysisMessage && <p className="muted" role="status">{analysisMessage}</p>}
        {visibleFacts.length > 0 && <div className="card stack">
          <strong>O que a IA identificou nos quadros</strong>
          <ul>{visibleFacts.map((fact, index) => <li key={index}>{fact}</li>)}</ul>
          <small className="muted">A IA analisou quatro quadros amostrados, não o vídeo inteiro. Confirme a identificação do produto.</small>
        </div>}
        <label className="stack">
          <strong>Categoria do produto</strong>
          <select value={draft.categoryId ?? ''} onChange={(event) => update('categoryId', event.target.value || null)}>
            <option value="">Sem categoria</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="stack">
          <strong>Nome do produto</strong>
          <input value={draft.productName ?? ''} onChange={(event) => update('productName', event.target.value)} placeholder="Ex.: Fogão 5 bocas" />
        </label>
        <div className="stack">
          <strong>Onde este vídeo será usado?</strong>
          <div className="toolbar-inline">
            {platforms.map((platform) => <label key={platform.id}>
              <input type="checkbox" checked={(draft.platformTargets ?? []).includes(platform.id)}
                onChange={(event) => {
                  const current = draft.platformTargets ?? [];
                  update('platformTargets', event.target.checked
                    ? [...current, platform.id]
                    : current.filter((value) => value !== platform.id));
                }} /> {platform.label}
            </label>)}
          </div>
        </div>
        <label className="stack">
          <strong>Legenda</strong>
          <textarea rows={4} value={draft.caption ?? ''} onChange={(event) => update('caption', event.target.value)} placeholder="Digite ou revise a legenda..." />
        </label>
        <label className="stack">
          <strong>Hashtags</strong>
          <textarea rows={2} value={draft.hashtags ?? ''} onChange={(event) => update('hashtags', event.target.value)} placeholder="#oferta #casa..." />
        </label>
        {(draft.platformTargets ?? []).map((target) => {
          const platform = platforms.find((entry) => entry.id === target);
          const copy = draft.platformContent?.[target] ?? {};
          return <fieldset className="card stack" key={target}>
            <legend><strong>Versão para {platform?.label ?? target}</strong></legend>
            <label className="stack">
              <strong>Legenda de {platform?.label ?? target}</strong>
              <textarea rows={3} value={copy.caption ?? ''} onChange={(event) => update('platformContent', {
                ...(draft.platformContent ?? {}),
                [target]: { ...copy, caption: event.target.value },
              })} placeholder="Legenda específica desta plataforma..." />
            </label>
            <label className="stack">
              <strong>Hashtags de {platform?.label ?? target}</strong>
              <textarea rows={2} value={copy.hashtags ?? ''} onChange={(event) => update('platformContent', {
                ...(draft.platformContent ?? {}),
                [target]: { ...copy, hashtags: event.target.value },
              })} placeholder="#hashtags específicas..." />
            </label>
          </fieldset>;
        })}
        <label className="stack">
          <strong>Link de afiliado</strong>
          <input type="url" value={draft.affiliateLink ?? ''} onChange={(event) => update('affiliateLink', event.target.value)} placeholder="Cole o link do produto" />
        </label>
        <label className="stack">
          <strong>Revisão</strong>
          <select value={draft.reviewStatus ?? 'pending'} onChange={(event) => update('reviewStatus', event.target.value as NonNullable<MediaItem['reviewStatus']>)}>
            <option value="pending">Pendente de revisão</option>
            <option value="approved">Aprovado para organizar</option>
            <option value="rejected">Não usar</option>
          </select>
        </label>
        <div className="toolbar-inline">
          <button className="btn" onClick={() => void save()}>Salvar informações</button>
          {saved && <span className="muted" role="status">Informações salvas.</span>}
        </div>
      </>}
    </section>
  );
}
