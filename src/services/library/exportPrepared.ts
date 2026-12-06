import { listCategories } from './library';
import { readLibraryFile } from './fsStore';
import { exportFolderName, writeExportFile } from './exportStore';
import type { MediaItem } from './types';

const platformFolders: Record<NonNullable<MediaItem['platformTargets']>[number], string> = {
  instagram: 'INSTAGRAM',
  youtube: 'YOUTUBE',
  tiktok: 'TIKTOK',
  shopee: 'SHOPEE',
};
const safeFolder = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'SEM_CATEGORIA';

export interface ExportReport { exported: number; skipped: number; errors: string[]; }

/** Copia somente vídeos aprovados para a pasta XFLUX escolhida pelo usuário. */
export async function exportApprovedVideos(items: MediaItem[]): Promise<ExportReport> {
  const report: ExportReport = { exported: 0, skipped: 0, errors: [] };
  const categories = await listCategories();
  const orderedVideos = items.filter((entry) => entry.kind === 'video').sort((a, b) => a.importedAt.localeCompare(b.importedAt));
  for (const item of items) {
    if (item.kind !== 'video' || item.reviewStatus !== 'approved' || !item.productName?.trim() || !item.platformTargets?.length) {
      report.skipped++;
      continue;
    }
    try {
      const original = await readLibraryFile(item.path);
      const category = categories.find((entry) => entry.id === item.categoryId)?.name ?? 'SEM_CATEGORIA';
      const productKey = item.productName.trim().toLocaleLowerCase();
      const sequence = orderedVideos.filter((entry) => entry.productName?.trim().toLocaleLowerCase() === productKey).findIndex((entry) => entry.id === item.id) + 1;
      const folder = exportFolderName(item.productName, item.id, Math.max(sequence, 1));
      for (const target of item.platformTargets) {
        const path = `SHOPEE/${platformFolders[target]}/${safeFolder(category)}/${folder}`;
        await writeExportFile(`${path}/video.${safeFolder(item.ext).toLowerCase()}`, original);
        const caption = [item.caption?.trim(), item.hashtags?.trim()].filter(Boolean).join('\n\n');
        await writeExportFile(`${path}/legenda_e_hashtags.txt`, new Blob([caption || 'Legenda ainda não preenchida.'], { type: 'text/plain;charset=utf-8' }));
        if (item.affiliateLink?.trim()) {
          await writeExportFile(`${path}/link_afiliado.txt`, new Blob([item.affiliateLink.trim()], { type: 'text/plain;charset=utf-8' }));
        }
        report.exported++;
      }
    } catch (error) {
      report.errors.push(`${item.name}: ${error instanceof Error ? error.message : 'falha ao exportar'}`);
    }
  }
  return report;
}
