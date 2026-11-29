import { isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { deleteOAuthCredential, readOAuthCredential, storeOAuthCredential } from '../security/credentialVault';

const WORKER_URL = 'https://xflux-social-ai.shopeexflux.workers.dev';
const DEVICE_PROVIDER = 'xflux-device';
const DEVICE_ACCOUNT = 'meta';
const META_PROVIDER = 'meta';
const REQUEST_TIMEOUT_MS = 15000;
const POLL_INTERVAL_MS = 2000;
const POLL_MAX_ATTEMPTS = 300; // até 10 minutos, como a validade do Worker
const MAX_CONSECUTIVE_FAILURES = 5;

interface DeviceSession {
  deviceId: string;
  deviceSecret: string;
}

interface MetaToken {
  accessToken: string;
  tokenType: string;
  expiresAt: number | null;
  savedAt: number;
}

interface OAuthStartResponse {
  authorizationUrl: string;
}

interface OAuthResult {
  pending: boolean;
  accessToken?: string;
  tokenType?: string;
  expiresAt?: number | null;
  error?: string;
}

/** Lançado quando o usuário cancela a conexão (ou sai da tela). */
export class MetaCancelled extends Error {
  constructor() { super('Conexão cancelada.'); this.name = 'MetaCancelled'; }
}
class MetaHttpError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'MetaHttpError'; }
}

async function jsonRequest<T>(path: string, init: RequestInit = {}, session?: DeviceSession, signal?: AbortSignal): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (session) {
    headers.set('x-xflux-device', session.deviceId);
    headers.set('x-xflux-device-secret', session.deviceSecret);
  }
  const signals: AbortSignal[] = [AbortSignal.timeout(REQUEST_TIMEOUT_MS)];
  if (signal) signals.push(signal);

  let response: Response;
  try {
    response = await fetch(`${WORKER_URL}${path}`, {
      ...init,
      credentials: 'omit',
      cache: 'no-store',
      headers,
      signal: AbortSignal.any(signals),
    });
  } catch {
    if (signal?.aborted) throw new MetaCancelled();
    throw new MetaHttpError(0, 'Sem resposta do serviço de autorização. Verifique sua internet e tente novamente.');
  }
  if (!response.ok) {
    let serverCode = '';
    let serverMessage = '';
    try {
      const body = await response.clone().json() as { error?: string; message?: string };
      serverCode = body.error || '';
      serverMessage = body.message || '';
    } catch { /* A resposta pode não ser JSON. */ }
    if (response.status === 404 && path.startsWith('/oauth/instagram/')) {
      throw new MetaHttpError(404, 'O serviço da Cloudflare ainda não recebeu a atualização do login direto do Instagram. É necessário atualizar o Worker antes de conectar.');
    }
    if (response.status === 410) throw new MetaHttpError(410, 'A autorização demorou demais. Volte ao XFLUX e tente novamente.');
    if (response.status === 401) throw new MetaHttpError(401, 'A instalação não foi reconhecida. Tente conectar novamente.');
    if (response.status === 503 && serverCode === 'instagram_not_configured') {
      throw new MetaHttpError(503, 'O login direto do Instagram ainda não foi configurado no Worker da Cloudflare. Faltam as variáveis do Instagram App ID e Redirect URI.');
    }
    if (response.status === 503) throw new MetaHttpError(503, 'O serviço de autorização ainda não está configurado. Confira as variáveis do Worker da Cloudflare.');
    throw new MetaHttpError(response.status, serverMessage || serverCode || `Falha no serviço de autorização (HTTP ${response.status}).`);
  }
  return response.json() as Promise<T>;
}

async function getDeviceSession(signal?: AbortSignal): Promise<DeviceSession> {
  const saved = await readOAuthCredential(DEVICE_PROVIDER, DEVICE_ACCOUNT);
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as DeviceSession;
      if (parsed.deviceId && parsed.deviceSecret) return parsed;
    } catch {
      // Registro local inválido: cria um novo sem afetar os dados do usuário.
    }
  }
  const created = await jsonRequest<DeviceSession>('/device/register', { method: 'POST' }, undefined, signal);
  if (!created.deviceId || !created.deviceSecret) throw new Error('O serviço não confirmou o registro desta instalação.');
  await storeOAuthCredential(DEVICE_PROVIDER, JSON.stringify(created), DEVICE_ACCOUNT);
  return created;
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) { reject(new MetaCancelled()); return; }
  const onAbort = () => { window.clearTimeout(id); reject(new MetaCancelled()); };
  const id = window.setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
  signal?.addEventListener('abort', onAbort, { once: true });
});

export type MetaAuthorizationState = 'none' | 'saved' | 'expired';

export async function getMetaAuthorizationState(): Promise<MetaAuthorizationState> {
  if (!isTauri()) return 'none';
  const raw = await readOAuthCredential(META_PROVIDER);
  if (!raw) return 'none';
  try {
    const token = JSON.parse(raw) as MetaToken;
    if (!token.accessToken) return 'none';
    if (token.expiresAt && token.expiresAt * 1000 <= Date.now()) return 'expired';
    return 'saved';
  } catch {
    return 'none';
  }
}

export async function disconnectMetaAuthorization(): Promise<void> {
  if (!isTauri()) throw new Error('A conexão oficial está disponível no aplicativo instalado para Windows.');
  await deleteOAuthCredential(META_PROVIDER);
}


export interface MetaPermission {
  permission: string;
  status: string;
}

export interface MetaPageAccount {
  id: string;
  name: string;
  tasks: string[];
  instagram: { id: string; username: string } | null;
}

export interface MetaAccountDiscovery {
  pages: MetaPageAccount[];
  permissions: MetaPermission[];
  missingPermissions: string[];
  checkedAt: number;
}

interface GraphErrorResponse {
  error?: { message?: string; type?: string; code?: number; error_subcode?: number };
}

async function metaGraphGet<T>(path: string, accessToken: string): Promise<T> {
  const url = new URL(`https://graph.facebook.com/v27.0/${path}`);
  url.searchParams.set('access_token', accessToken);
  const response = await fetch(url.toString(), { method: 'GET', cache: 'no-store' });
  const data = await response.json() as T & GraphErrorResponse;
  if (!response.ok || data.error) {
    const message = data.error?.message || `A Meta respondeu com HTTP ${response.status}.`;
    throw new Error(`Não foi possível consultar as contas da Meta: ${message}`);
  }
  return data;
}

/** Consulta páginas e perfis profissionais usando a credencial já salva no cofre do Windows. */
export async function discoverMetaAccounts(): Promise<MetaAccountDiscovery> {
  if (!isTauri()) throw new Error('A identificação das contas está disponível no aplicativo instalado para Windows.');
  const raw = await readOAuthCredential(META_PROVIDER);
  if (!raw) throw new Error('A autorização Meta não está salva neste computador. Conecte a Meta primeiro.');

  let token: MetaToken;
  try { token = JSON.parse(raw) as MetaToken; }
  catch { throw new Error('A credencial Meta salva está inválida.'); }
  if (!token.accessToken) throw new Error('A credencial Meta não contém um token válido.');
  if (token.expiresAt && token.expiresAt * 1000 <= Date.now()) {
    throw new Error('A autorização Meta expirou. Será necessário renovar a conexão.');
  }

  const [pageResponse, permissionResponse] = await Promise.all([
    metaGraphGet<{ data?: Array<{ id: string; name: string; tasks?: string[]; instagram_business_account?: { id: string; username?: string } }> }>(
      'me/accounts?fields=id,name,tasks,instagram_business_account{id,username}&limit=100',
      token.accessToken,
    ),
    metaGraphGet<{ data?: Array<{ permission: string; status: string }> }>('me/permissions', token.accessToken),
  ]);

  const permissions = permissionResponse.data ?? [];
  const granted = new Set(permissions.filter((p) => p.status === 'granted').map((p) => p.permission));
  const required = ['pages_show_list', 'pages_read_engagement', 'instagram_basic', 'instagram_content_publish'];
  return {
    pages: (pageResponse.data ?? []).map((page) => ({
      id: page.id,
      name: page.name,
      tasks: page.tasks ?? [],
      instagram: page.instagram_business_account
        ? { id: page.instagram_business_account.id, username: page.instagram_business_account.username || '' }
        : null,
    })),
    permissions,
    missingPermissions: required.filter((permission) => !granted.has(permission)),
    checkedAt: Math.floor(Date.now() / 1000),
  };
}

export interface ConnectOptions {
  /** Permite cancelar a conexão (botão Cancelar ou saída da tela). */
  signal?: AbortSignal;
  /** Recebe o link de autorização para a tela oferecer "Copiar link". */
  onAuthorizationUrl?: (url: string) => void;
}

export async function connectMetaAuthorization(onStatus?: (message: string) => void, options: ConnectOptions = {}): Promise<void> {
  const { signal, onAuthorizationUrl } = options;
  if (!isTauri()) throw new Error('A conexão oficial está disponível no aplicativo instalado para Windows.');

  onStatus?.('Preparando a conexão segura...');
  const session = await getDeviceSession(signal);
  const started = await jsonRequest<OAuthStartResponse>('/oauth/meta/start', {
    method: 'POST',
    body: JSON.stringify({}),
  }, session, signal);

  let authorization: URL;
  try {
    authorization = new URL(started.authorizationUrl);
  } catch {
    throw new Error('A Meta retornou um endereço de autorização inválido.');
  }
  if (authorization.protocol !== 'https:' || authorization.hostname !== 'www.facebook.com') {
    throw new Error('O endereço de autorização não pertence ao site oficial da Meta.');
  }
  // O ID de um app da Meta é numérico. Se não for, o Facebook mostraria "ID do App inválido":
  // melhor avisar aqui, sem abrir nenhuma página.
  const clientId = authorization.searchParams.get('client_id') ?? '';
  if (!/^\d{8,20}$/.test(clientId)) {
    throw new Error('O serviço de autorização da Meta está sem o ID do aplicativo ou com ele inválido. Nenhuma página foi aberta. Avise o responsável pelo XFLUX.');
  }

  onAuthorizationUrl?.(authorization.toString());
  onStatus?.('Abrindo o login oficial da Meta...');
  try {
    await openUrl(authorization.toString());
    onStatus?.('Aguardando você concluir a autorização no navegador...');
  } catch {
    onStatus?.('Não foi possível abrir o navegador automaticamente. Use "Copiar link de autorização" e cole no navegador que você usa. Aguardando...');
  }

  // A resposta OAuth fica disponível por até dez minutos e só pode ser retirada uma vez.
  let failures = 0;
  for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt += 1) {
    await wait(POLL_INTERVAL_MS, signal);
    let result: OAuthResult;
    try {
      result = await jsonRequest<OAuthResult>('/oauth/meta/result', { method: 'GET' }, session, signal);
      failures = 0;
    } catch (error) {
      if (error instanceof MetaCancelled) throw error;
      // Erros definitivos encerram; falhas de rede passageiras permitem novas consultas.
      if (error instanceof MetaHttpError && (error.status === 401 || error.status === 410 || error.status === 503)) throw error;
      failures += 1;
      if (failures >= MAX_CONSECUTIVE_FAILURES) throw error;
      continue;
    }
    if (result.pending) continue;
    if (result.error === 'authorization_cancelled') throw new Error('Você cancelou ou recusou a autorização na Meta.');
    if (result.error === 'token_exchange_failed') throw new Error('A Meta não confirmou a autorização. Confira a configuração do aplicativo e tente novamente.');
    if (result.error) throw new Error('A Meta não concluiu a autorização. Volte ao XFLUX e tente novamente.');
    if (!result.accessToken) throw new Error('A Meta não entregou uma credencial válida. Tente novamente.');

    const token: MetaToken = {
      accessToken: result.accessToken,
      tokenType: result.tokenType || 'bearer',
      expiresAt: result.expiresAt ?? null,
      savedAt: Math.floor(Date.now() / 1000),
    };
    await storeOAuthCredential(META_PROVIDER, JSON.stringify(token));
    onStatus?.('Autorização recebida e salva no cofre seguro do Windows.');
    return;
  }
  throw new Error('A autorização não foi concluída dentro do prazo. Você pode tentar novamente.');
}


export interface InstagramProfile {
  id: string;
  username: string;
  expiresAt: number | null;
}

interface InstagramOAuthResult {
  pending: boolean;
  accessToken?: string;
  expiresAt?: number | null;
  error?: string;
}

interface InstagramToken {
  accessToken: string;
  expiresAt: number | null;
  savedAt: number;
}

export type InstagramAuthorizationState = 'none' | 'saved' | 'expired';

export async function getInstagramAuthorizationState(): Promise<InstagramAuthorizationState> {
  if (!isTauri()) return 'none';
  const raw = await readOAuthCredential('instagram');
  if (!raw) return 'none';
  try {
    const token = JSON.parse(raw) as InstagramToken;
    if (!token.accessToken) return 'none';
    if (token.expiresAt && token.expiresAt * 1000 <= Date.now()) return 'expired';
    return 'saved';
  } catch { return 'none'; }
}

export async function discoverInstagramProfile(): Promise<InstagramProfile> {
  if (!isTauri()) throw new Error('A identificação do Instagram está disponível no aplicativo instalado para Windows.');
  const raw = await readOAuthCredential('instagram');
  if (!raw) throw new Error('A autorização direta do Instagram não está salva neste computador.');
  let token: InstagramToken;
  try { token = JSON.parse(raw) as InstagramToken; }
  catch { throw new Error('A credencial do Instagram salva está inválida.'); }
  if (!token.accessToken) throw new Error('A credencial do Instagram não contém um token válido.');
  if (token.expiresAt && token.expiresAt * 1000 <= Date.now()) throw new Error('A autorização do Instagram expirou.');
  const url = new URL('https://graph.instagram.com/v27.0/me');
  url.searchParams.set('fields', 'user_id,username');
  url.searchParams.set('access_token', token.accessToken);
  const response = await fetch(url.toString(), { method: 'GET', cache: 'no-store' });
  const data = await response.json() as { user_id?: string | number; id?: string | number; username?: string; error?: { message?: string } };
  if (!response.ok || data.error || !(data.user_id || data.id)) {
    throw new Error(data.error?.message || 'O Instagram não retornou a identificação da conta profissional.');
  }
  return { id: String(data.user_id || data.id), username: data.username || '', expiresAt: token.expiresAt };
}

export async function disconnectInstagramAuthorization(): Promise<void> {
  if (!isTauri()) throw new Error('A conexão está disponível no aplicativo instalado para Windows.');
  await deleteOAuthCredential('instagram');
}

export async function connectInstagramLoginAuthorization(
  onStatus?: (message: string) => void,
  options: ConnectOptions = {},
): Promise<void> {
  const { signal, onAuthorizationUrl } = options;
  if (!isTauri()) throw new Error('A conexão oficial está disponível no aplicativo instalado para Windows.');
  onStatus?.('Preparando o login direto do Instagram...');
  const session = await getDeviceSession(signal);
  const started = await jsonRequest<OAuthStartResponse>('/oauth/instagram/start', { method: 'POST', body: JSON.stringify({}) }, session, signal);
  let authorization: URL;
  try { authorization = new URL(started.authorizationUrl); }
  catch { throw new Error('O Instagram retornou um endereço de autorização inválido.'); }
  if (authorization.protocol !== 'https:' || authorization.hostname !== 'www.instagram.com') {
    throw new Error('O endereço de autorização não pertence ao site oficial do Instagram.');
  }
  onAuthorizationUrl?.(authorization.toString());
  onStatus?.('Abrindo o login oficial do Instagram...');
  try {
    await openUrl(authorization.toString());
    onStatus?.('Conclua a autorização no Instagram e volte ao XFLUX...');
  } catch {
    onStatus?.('Abra o link de autorização copiado no navegador e conclua o login do Instagram...');
  }
  let failures = 0;
  for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt += 1) {
    await wait(POLL_INTERVAL_MS, signal);
    let result: InstagramOAuthResult;
    try {
      result = await jsonRequest<InstagramOAuthResult>('/oauth/instagram/result', { method: 'GET' }, session, signal);
      failures = 0;
    } catch (error) {
      if (error instanceof MetaCancelled) throw error;
      if (error instanceof MetaHttpError && (error.status === 401 || error.status === 410 || error.status === 503)) throw error;
      failures += 1;
      if (failures >= MAX_CONSECUTIVE_FAILURES) throw error;
      continue;
    }
    if (result.pending) continue;
    if (result.error) throw new Error('O Instagram não concluiu a autorização: ' + result.error);
    if (!result.accessToken) throw new Error('O Instagram não entregou uma credencial válida.');
    const token: InstagramToken = {
      accessToken: result.accessToken,
      expiresAt: result.expiresAt ?? null,
      savedAt: Math.floor(Date.now() / 1000),
    };
    await storeOAuthCredential('instagram', JSON.stringify(token));
    onStatus?.('Autorização do Instagram salva no cofre seguro do Windows. Verificando o perfil...');
    return;
  }
  throw new Error('A autorização do Instagram não foi concluída dentro do prazo.');
}
