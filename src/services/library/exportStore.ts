/**
 * Exportação segura para uma pasta escolhida pelo usuário.
 * Os arquivos exportados ficam em <pasta escolhida>/XFLUX e nunca substituem arquivos existentes.
 */
import { isTauri } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';
import { exists, mkdir, writeFile } from '@tauri-apps/plugin-fs';
import { kvGet } from '../db';

const KEY = 'libraryDir';
type Dir = FileSystemDirectoryHandle;
interface FileHandleLike {
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
}
const safe = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'SEM_NOME';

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
  if (!base) throw new Error('Escolha primeiro a pasta da Biblioteca.');
  if (isTauri()) {
    if (typeof base !== 'string') throw new Error('Pasta local inválida. Selecione novamente a pasta da Biblioteca.');
    return exists(await join(base, 'XFLUX', ...relativePath.split('/').filter(Boolean)));
  }
  if (typeof base === 'string') throw new Error('Pasta local inválida. Selecione novamente a pasta da Biblioteca.');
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
  if (!base) throw new Error('Escolha primeiro a pasta da Biblioteca.');
  if (isTauri()) {
    if (typeof base !== 'string') throw new Error('Pasta local inválida. Selecione novamente a pasta da Biblioteca.');
    const fullPath = await join(base, 'XFLUX', ...relativePath.split('/').filter(Boolean));
    if (await exists(fullPath)) throw new Error('O arquivo já existe; nenhum arquivo foi substituído.');
    const parts = relativePath.split('/').filter(Boolean);
    parts.pop();
    await mkdir(await join(base, 'XFLUX', ...parts), { recursive: true });
    await writeFile(fullPath, new Uint8Array(await data.arrayBuffer()));
    return;
  }
  if (typeof base === 'string') throw new Error('Pasta local inválida. Selecione novamente a pasta da Biblioteca.');
  await writeBrowser(base, relativePath, data);
}

export const exportFolderName = (productName: string, itemId: string, sequence: number) => `${safe(productName)}${String(sequence).padStart(2, '0')}_${itemId.slice(0, 6)}`;
