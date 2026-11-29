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
      setMetaAccounts(null);
      setMetaDiscoveryAttempted(false);
      setMetaMessage('Autorização Meta salva no cofre seguro do Windows. O XFLUX vai verificar as contas do Instagram compartilhadas e as Páginas disponíveis.');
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
      setMetaMessage(result.instagramAccounts.length
        ? 'A Meta confirmou as contas profissionais do Instagram compartilhadas com o XFLUX.'
        : 'A Meta não retornou uma conta profissional do Instagram. No Login Unificado, é necessário selecionar o portfólio empresarial e compartilhar a conta do Instagram durante a autorização.');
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
      <Notice>Facebook e Instagram usam o Login Unificado oficial da Meta. Você pode entrar com Instagram ou Facebook e compartilhar sua conta profissional do Instagram sem precisar de uma Página do Facebook. A autorização existente só é substituída depois que uma nova conexão termina com sucesso.</Notice>
      {metaMessage && <Notice>{metaMessage}</Notice>}
      {metaError && <Notice tone="warn">{metaError}</Notice>}
      {metaStateError && <Notice tone="warn">Não foi possível verificar o estado da autorização no cofre do Windows: {metaStateError} A credencial não foi apagada por esta consulta.</Notice>}
      {metaState === 'saved' && <Notice>A autorização Meta está salva no cofre seguro do Windows. O perfil do Instagram só será marcado como conectado depois que a Meta retornar o ID e o nome de usuário da conta compartilhada.</Notice>}
      {metaState === 'expired' && <Notice tone="warn">A autorização Meta salva neste computador expirou. Faça a conexão novamente.</Notice>}

      <div className="card" style={{ alignItems: 'stretch', textAlign: 'left' }}>
        <strong>Meta — Login Unificado</strong>
        <small className="muted">Uma única autorização oficial permite escolher Instagram ou Facebook. A conexão do Instagram não exige Página do Facebook.</small>
        <div className="toolbar">
          <button className="btn small" disabled={metaBusy} onClick={() => void connectMeta()}>
            {metaBusy ? 'Aguardando autorização...' : metaState === 'saved' ? 'Conectar / atualizar contas' : 'Conectar Facebook e Instagram'}
          </button>
          {metaBusy && <button className="btn ghost small" onClick={cancelMeta}>Cancelar</button>}
          {metaBusy && metaUrl && <button className="btn ghost small" onClick={() => void copyMetaLink()}>Copiar link de autorização</button>}
          {metaState !== 'none' && <button className="btn ghost small" disabled={metaBusy} onClick={() => void disconnectMeta()}>Desconectar Meta</button>}
        </div>
      </div>
      <div className="card" style={{ alignItems: 'stretch', textAlign: 'left' }}>
        <strong>Instagram profissional — Login Unificado</strong>
        <small className="muted">Use este botão para abrir a autorização oficial da Meta. Na janela, escolha entrar com Instagram ou Facebook, selecione o portfólio empresarial e marque a conta profissional do Instagram para compartilhar com o XFLUX. Não é necessária uma Página do Facebook.</small>
        <div className="toolbar">
          <button className="btn small" disabled={metaBusy} onClick={() => void connectMeta()}>
            {metaBusy ? 'Aguardando Meta...' : (metaAccounts?.instagramAccounts.length ?? 0) > 0 ? 'Atualizar conexão do Instagram' : 'Conectar Instagram'}
          </button>
        </div>
        {metaAccounts?.instagramAccounts.map((account) => <div key={account.id}>
          <span className="pill ok">Instagram conectado — @{account.username || 'perfil profissional'}</span>
          <small className="muted">ID do Instagram: {account.id}</small>
        </div>)}
        {metaState === 'saved' && metaAccounts && metaAccounts.instagramAccounts.length === 0 && <span className="pill warn">Autorização salva — nenhuma conta do Instagram compartilhada foi encontrada</span>}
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
          <strong>Contas profissionais do Instagram ({metaAccounts.instagramAccounts.length})</strong>
          {metaAccounts.instagramAccounts.length === 0
            ? <small className="muted">Nenhuma conta foi compartilhada. Faça uma nova autorização e selecione o Instagram profissional na etapa de ativos da Meta.</small>
            : metaAccounts.instagramAccounts.map((account) => <div className="card" key={account.id} style={{ alignItems: 'stretch', textAlign: 'left' }}>
                <strong>@{account.username || 'perfil profissional'}</strong>
                <small className="muted">Instagram ID: {account.id}</small>
              </div>)}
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
          <small className="muted">Última consulta: {new Date(metaAccounts.checkedAt * 1000).toLocaleString(locale)}</small>
        </>}
      </div>}
      <div className="grid nets">
        {ADAPTERS.map((n) => {
          const facts = getFacts(n.id);
          const route = planRoute(n.id);
          const usesMeta = n.id === 'facebook' || n.id === 'instagram';
          return (
            <div className="card net" key={n.id} style={{ alignItems: 'stretch', textAlign: 'left' }}>
              <div className="row"><div className="net-dot" style={{ background: n.color }}>{n.name[0]}</div><strong>{n.priority}. {n.name}</strong></div>
              <div className="row">
                {usesMeta && ((n.id === 'facebook' && (metaAccounts?.pages.length ?? 0) > 0) || (n.id === 'instagram' && (metaAccounts?.instagramAccounts.length ?? 0) > 0))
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
              {n.id === 'instagram' && <small className="muted">A conexão usa o Login Unificado da Meta e não exige Página do Facebook. A publicação automática ainda é uma etapa separada.</small>}
              {n.id === 'facebook' && <small className="muted">A identificação de uma Página do Facebook é independente da conta profissional do Instagram.</small>}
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
