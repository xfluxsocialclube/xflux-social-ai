import { useCallback, useEffect, useRef, useState } from 'react';
import { Notice } from '../components/Notice';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/pt';
import { ADAPTERS } from '../services/publishing/adapters';
import { getFacts } from '../services/publishing/catalog';
import { planRoute } from '../services/publishing/delivery';
import { getPlanNetworks, setPlanNetworks } from '../services/planner/plans';
import {
  connectMetaAuthorization,
  disconnectMetaAuthorization,
  getMetaAuthorizationState,
  MetaCancelled,
  type MetaAuthorizationState,
  discoverMetaAccounts,
  type MetaAccountDiscovery,
} from '../services/oauth/meta';

export function Networks() {
  const { t, locale } = useI18n();
  const [chosen, setChosen] = useState<string[]>(() => getPlanNetworks());
  const [open, setOpen] = useState<string | null>(null);
  const [metaState, setMetaState] = useState<MetaAuthorizationState>('none');
  const [metaStateError, setMetaStateError] = useState<string | null>(null);
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaMessage, setMetaMessage] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaUrl, setMetaUrl] = useState<string | null>(null);
  const [metaAccounts, setMetaAccounts] = useState<MetaAccountDiscovery | null>(null);
  const [accountsBusy, setAccountsBusy] = useState(false);
  const [metaDiscoveryAttempted, setMetaDiscoveryAttempted] = useState(false);
  const metaAbort = useRef<AbortController | null>(null);

  const refreshMeta = useCallback(async () => {
    try {
      setMetaState(await getMetaAuthorizationState());
      setMetaStateError(null);
    } catch (error) {
      // Não transformar falha ao acessar o cofre do Windows em falsa indicação de desconexão.
      setMetaState('none');
      setMetaStateError(error instanceof Error ? error.message : 'Não foi possível consultar o cofre seguro do Windows.');
    }
  }, []);

  useEffect(() => { void refreshMeta(); }, [refreshMeta]);
  // Sair da tela cancela a espera da autorização, para o botão nunca ficar preso.
  useEffect(() => () => { metaAbort.current?.abort(); }, []);

  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    setChosen(next); setPlanNetworks(next);
  };

  const connectMeta = async () => {
    if (metaBusy) return;
    const ctrl = new AbortController();
    metaAbort.current = ctrl;
    setMetaBusy(true); setMetaError(null); setMetaUrl(null); setMetaMessage('Preparando a conexão segura...');
    try {
      await connectMetaAuthorization(setMetaMessage, { signal: ctrl.signal, onAuthorizationUrl: setMetaUrl });
      await refreshMeta();
      setMetaMessage('Autorização Meta salva no cofre seguro do Windows. A identificação das contas e as permissões ainda serão verificadas.');
    } catch (error) {
      if (error instanceof MetaCancelled) {
        setMetaMessage('Conexão cancelada. Você pode tentar de novo.');
      } else {
        setMetaError(error instanceof Error ? error.message : 'Não foi possível conectar à Meta.');
        setMetaMessage(null);
      }
    } finally {
      if (metaAbort.current === ctrl) { metaAbort.current = null; setMetaBusy(false); setMetaUrl(null); }
    }
  };

  const cancelMeta = () => metaAbort.current?.abort();

  const copyMetaLink = async () => {
    if (!metaUrl) return;
    try {
      await navigator.clipboard.writeText(metaUrl);
      setMetaMessage('Link copiado. Cole no navegador que você usa e conclua a autorização.');
    } catch {
      setMetaError('Não foi possível copiar o link.');
    }
  };

  const identifyMetaAccounts = async () => {
    if (accountsBusy) return;
    setMetaDiscoveryAttempted(true);
    setAccountsBusy(true); setMetaError(null);
    try {
      const result = await discoverMetaAccounts();
      setMetaAccounts(result);
      setMetaMessage(result.pages.length
        ? 'A Meta retornou as páginas que esta conta pode administrar.'
        : 'A Meta respondeu, mas não encontrou páginas acessíveis nesta autorização.');
    } catch (error) {
      setMetaError(error instanceof Error ? error.message : 'Não foi possível identificar as contas da Meta.');
    } finally { setAccountsBusy(false); }
  };

  // A identificação deve acontecer automaticamente após localizar a credencial salva.
  // A tentativa é controlada para não repetir em loop quando a Meta retornar um erro.
  useEffect(() => {
    if (metaState === 'saved' && !metaDiscoveryAttempted && !accountsBusy) {
      void identifyMetaAccounts();
    }
  }, [metaState, metaDiscoveryAttempted, accountsBusy]);

  const disconnectMeta = async () => {
    setMetaBusy(true); setMetaError(null);
    try {
      await disconnectMetaAuthorization();
      await refreshMeta();
      setMetaMessage('A credencial Meta foi removida do cofre seguro deste computador.');
    } catch (error) {
      setMetaError(error instanceof Error ? error.message : 'Não foi possível remover a autorização.');
    } finally { setMetaBusy(false); }
  };

  return (
    <div className="stack">
      <h2 style={{ margin: 0 }}>{t('pub.int.title')}</h2>
      <Notice>O XFLUX funciona no dispositivo do cliente. Vídeos, legendas, calendário, fila e histórico permanecem no armazenamento escolhido pelo próprio cliente. O serviço seguro é usado somente para concluir a autorização da rede social.</Notice>
      <Notice>O login oficial da Meta e o armazenamento seguro da credencial já estão disponíveis. A identificação das páginas e perfis, a validação das permissões e a publicação real são etapas separadas. Nenhuma publicação será simulada.</Notice>
      {metaMessage && <Notice>{metaMessage}</Notice>}
      {metaError && <Notice tone="warn">{metaError}</Notice>}
      {metaStateError && <Notice tone="warn">Não foi possível verificar o estado da autorização no cofre do Windows: {metaStateError} A credencial não foi apagada por esta consulta.</Notice>}
      {metaState === 'saved' && <Notice>A autorização Meta está salva no cofre seguro do Windows. Instagram e Facebook ainda não serão apresentados como contas verificadas até consultarmos os dados oficiais da Meta.</Notice>}
      {metaState === 'expired' && <Notice tone="warn">A autorização Meta salva neste computador expirou. Faça a conexão novamente.</Notice>}

      <div className="card" style={{ alignItems: 'stretch', textAlign: 'left' }}>
        <strong>Conta Meta — Facebook + Instagram</strong>
        <small className="muted">Uma única autorização oficial para disponibilizar os ativos do Facebook e do Instagram que sua conta tiver permissão para acessar.</small>
        <div className="toolbar">
          <button className="btn small" disabled={metaBusy} onClick={() => void connectMeta()}>
            {metaBusy ? 'Aguardando autorização...' : metaState === 'saved' ? 'Refazer autorização Meta' : 'Conectar Facebook + Instagram'}
          </button>
          {metaBusy && <button className="btn ghost small" onClick={cancelMeta}>Cancelar</button>}
          {metaBusy && metaUrl && <button className="btn ghost small" onClick={() => void copyMetaLink()}>Copiar link de autorização</button>}
          {metaState !== 'none' && <button className="btn ghost small" disabled={metaBusy} onClick={() => void disconnectMeta()}>Desconectar Meta</button>}
        </div>
      </div>
      {metaState === 'saved' && <div className="card" style={{ alignItems: 'stretch', textAlign: 'left' }}>
        <strong>Identificação das contas</strong>
        <small className="muted">Consulta oficial usando a autorização já salva no cofre do Windows. Nenhum token é exibido ou enviado para armazenamento externo pelo XFLUX.</small>
        <div className="toolbar">
          <button className="btn small" disabled={accountsBusy} onClick={() => void identifyMetaAccounts()}>
            {accountsBusy ? 'Consultando Meta...' : metaAccounts ? 'Atualizar contas' : 'Identificar minhas contas'}
          </button>
        </div>
        {metaAccounts && <>
          <strong>Páginas do Facebook ({metaAccounts.pages.length})</strong>
          {metaAccounts.pages.length === 0
            ? <small className="muted">Nenhuma página foi retornada. Verifique se seu perfil administra uma Página e se a permissão pages_show_list foi concedida.</small>
            : metaAccounts.pages.map((page) => <div className="card" key={page.id} style={{ alignItems: 'stretch', textAlign: 'left' }}>
                <strong>{page.name}</strong>
                <small className="muted">Página ID: {page.id}</small>
                <small className="muted">Permissões na página: {page.tasks.length ? page.tasks.join(', ') : 'Não informadas'}</small>
                {page.instagram
                  ? <><strong>Instagram: @{page.instagram.username || 'perfil profissional'}</strong><small className="muted">Instagram ID: {page.instagram.id}</small></>
                  : <small className="muted">Nenhuma conta profissional do Instagram vinculada foi retornada para esta Página.</small>}
              </div>)}
          <strong>Permissões Meta</strong>
          <small className="muted">{metaAccounts.permissions.filter((p) => p.status === 'granted').length} permissões concedidas.</small>
          {metaAccounts.missingPermissions.length > 0
            ? <small className="muted">Ainda não concedidas: {metaAccounts.missingPermissions.join(', ')}. A publicação no Instagram exige as permissões correspondentes.</small>
            : <small className="muted">As permissões verificadas para leitura e publicação estão concedidas.</small>}
          <small className="muted">Última consulta: {new Date(metaAccounts.checkedAt * 1000).toLocaleString(locale)}</small>
        </>}
      </div>}
      <div className="grid nets">
        {ADAPTERS.map((n) => {
          const facts = getFacts(n.id);
          const route = planRoute(n.id);
          const usesMeta = n.id === 'instagram' || n.id === 'facebook';
          return (
            <div className="card net" key={n.id} style={{ alignItems: 'stretch', textAlign: 'left' }}>
              <div className="row"><div className="net-dot" style={{ background: n.color }}>{n.name[0]}</div><strong>{n.priority}. {n.name}</strong></div>
              <div className="row">
                {usesMeta && ((n.id === 'facebook' && (metaAccounts?.pages.length ?? 0) > 0) || (n.id === 'instagram' && (metaAccounts?.pages.some((page) => Boolean(page.instagram)) ?? false)))
                  ? <span className="pill ok">Conectada — conta identificada pela Meta</span>
                  : usesMeta && metaState === 'saved' && (accountsBusy || !metaDiscoveryAttempted)
                    ? <span className="pill">Verificando conta na Meta...</span>
                    : usesMeta && metaState === 'saved' && metaAccounts
                      ? <span className="pill warn">Conta não identificada</span>
                      : usesMeta && metaState === 'saved'
                        ? <span className="pill warn">Autorização salva — aguardando verificação</span>
                        : usesMeta && metaState === 'expired'
                    ? <span className="pill warn">Autorização expirada</span>
                    : usesMeta && metaStateError
                      ? <span className="pill warn">Estado da autorização não verificado</span>
                      : <span className="pill off">{t('pub.conn.not-connected')}</span>}
              </div>
              {facts && <div className="stack" style={{ gap: '.2rem' }}>
                <small className="muted">{t(`pub.avail.${facts.directPublish}` as TranslationKey)}</small>
                <small className="muted">{t(`pub.sched.${facts.nativeSchedule}` as TranslationKey)}</small>
                <small className="muted">{t(`pub.unat.${facts.unattended}` as TranslationKey)}</small>
              </div>}
              <span className="pill">{t('pub.route.assisted')}</span>
              {route.blockers[0] && <small className="muted">{t('pub.route.missing')}: {t(`pub.blk.${route.blockers[0]}` as TranslationKey)}</small>}
              <div className="toolbar">
                <button className="btn ghost small" onClick={() => setOpen(open === n.id ? null : n.id)}>{open === n.id ? t('pub.hide') : t('pub.details')}</button>
              </div>
              {usesMeta && <small className="muted">Este serviço usa a autorização única da Meta exibida acima. A conta e as permissões específicas ainda serão identificadas pela consulta oficial à Meta.</small>}
              <label className="switch-row"><input type="checkbox" checked={chosen.includes(n.id)} onChange={() => toggle(n.id)} /><span>{t('net.usePlan')}</span></label>
              {open === n.id && facts && <div className="stack" style={{ gap: '.4rem' }}>
                <strong>{t('pub.route.missing')}</strong>
                <ul className="list">{route.blockers.map((b) => <li key={b}><small>{t(`pub.blk.${b}` as TranslationKey)}</small></li>)}</ul>
                <strong>{t('pub.details')}</strong>
                <ul className="list">{facts.facts.map((f) => <li key={f}><small>{t(f)}</small></li>)}</ul>
                <small className="muted">{t('pub.checkedOn')}: {new Date(`${facts.checkedOn}T12:00:00`).toLocaleDateString(locale)}</small>
                <small>{t('pub.sources')}: {facts.sources.map((s, i) => <span key={s.url}>{i ? ' · ' : ''}<a href={s.url} target="_blank" rel="noopener noreferrer"><u>{s.label}</u></a></span>)}</small>
              </div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
