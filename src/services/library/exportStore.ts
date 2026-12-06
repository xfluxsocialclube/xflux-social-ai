/**
 * Destino independente da biblioteca. Pode ser uma pasta local ou uma pasta
 * sincronizada pelos aplicativos oficiais do Google Drive/OneDrive.
 * Nunca substitui arquivos existentes.
 */
import { isTauri } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { exists, mkdir, writeFile } from '@tauri-apps/plugin-fs';
import { kvGet, kvSet } from '../db';

const KEY = 'exportDir';
type Dir = FileSystemDirectoryHandle & {
  queryPermission?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
};
interface Picker { showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<Dir>; }
interface FileHandleLike {
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
}
const safe = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'SEM_NOME';

export async function chooseExportFolder(): Promise<boolean> {
  if (isTauri()) {
    const selected = await openDialog({ directory: true, multiple: false, recursive: true, title: 'Escolha a pasta onde o XFLUX organizará as cópias aprovadas' });
    if (typeof selected !== 'string' || !selected) return false;
    await kvSet(KEY, selected);
    return true;
  }
  const picker = window as unknown as Picker;
  if (!picker.showDirectoryPicker) throw new Error('Este navegador não oferece seleção de pastas. Use o aplicativo XFLUX para Windows.');
  const selected = await picker.showDirectoryPicker({ mode: 'readwrite' });
  await kvSet(KEY, selected);
  try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
  return true;
}

export async function hasExportFolder(): Promise<boolean> {
  const base = await kvGet<string | Dir>(KEY);
  if (!base) return false;
  if (isTauri()) return typeof base === 'string' && await exists(base);
  if (typeof base === 'string') return false;
  try {
    if (!base.queryPermission) return false;
    const permission = await base.queryPermission({ mode: 'readwrite' });
    return permission === 'granted';
  } catch { return false; }
}

async function writeBrowser(root: Dir, relativePath: string, data: Blob): Promise<void> {
  const parts = relativePath.split('/').filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) throw new Error('Nome de arquivo inválido.');
  let dir = await root.getDirectoryHandle('XFLUX', { create: true });
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
  try {
    await dir.getFileHandle(fileName, { create: false });
    throw new Error('O arquivo já existe; nenhum arquivo foi substituído.');
  } catch (error) {
    if (error instanceof Error && error.message.includes('já existe')) throw error;
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
  const handle = await dir.getFileHandle(fileName, { create: true }) as unknown as FileHandleLike;
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

export async function exportFileExists(relativePath: string): Promise<boolean> {
  const base = await kvGet<string | Dir>(KEY);
  if (!base) throw new Error('Escolha primeiro a pasta de destino.');
  if (isTauri()) {
    if (typeof base !== 'string') throw new Error('Pasta de destino inválida. Selecione novamente.');
    return exists(await join(base, 'XFLUX', ...relativePath.split('/').filter(Boolean)));
  }
  if (typeof base === 'string') throw new Error('Pasta de destino inválida. Selecione novamente.');
  const parts = relativePath.split('/').filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) throw new Error('Nome de arquivo inválido.');
  let dir = base;
  try {
    dir = await dir.getDirectoryHandle('XFLUX');
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    await dir.getFileHandle(fileName);
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return false;
    throw error;
  }
}

export async function writeExportFile(relativePath: string, data: Blob): Promise<void> {
  const base = await kvGet<string | Dir>(KEY);
  if (!base) throw new Error('Escolha primeiro a pasta de destino.');
  if (isTauri()) {
    if (typeof base !== 'string') throw new Error('Pasta de destino inválida. Selecione novamente.');
    const fullPath = await join(base, 'XFLUX', ...relativePath.split('/').filter(Boolean));
    if (await exists(fullPath)) throw new Error('O arquivo já existe; nenhum arquivo foi substituído.');
    const parts = relativePath.split('/').filter(Boolean);
    parts.pop();
    await mkdir(await join(base, 'XFLUX', ...parts), { recursive: true });
    await writeFile(fullPath, new Uint8Array(await data.arrayBuffer()));
    return;
  }
  if (typeof base === 'string') throw new Error('Pasta de destino inválida. Selecione novamente.');
  await writeBrowser(base, relativePath, data);
}

export const exportFolderName = (productName: string, itemId: string, sequence: number) => `${safe(productName)}${String(sequence).padStart(2, '0')}_${itemId.slice(0, 6)}`;
