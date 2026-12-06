import { listCategories } from './library';
import { readLibraryFile } from './fsStore';
import { exportFileExists, exportFolderName, writeExportFile } from './exportStore';
import type { MediaItem } from './types';

const platformFolders: Record<NonNullable<MediaItem['platformTargets']>[number], string> = {
  instagram: 'INSTAGRAM',
  youtube: 'YOUTUBE',
  tiktok: 'TIKTOK',
  shopee: 'SHOPEE',
};
const safeFolder = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'SEM_CATEGORIA';
const safeExtension = (value: string) => value.replace(/^\./, '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';

export interface ExportReport { exported: number; skipped: number; errors: string[]; }

/** Copia somente vídeos aprovados para a pasta XFLUX escolhida pelo usuário. */
export async function exportApprovedVideos(items: MediaItem[]): Promise<ExportReport> {
  const report: ExportReport = { exported: 0, skipped: 0, errors: [] };
  const categories = await listCategories();
  const orderedVideos = items.filter((entry) => entry.kind === 'video')
    .sort((a, b) => a.importedAt.localeCompare(b.importedAt));

  for (const item of items) {
    if (item.kind !== 'video' || item.reviewStatus !== 'approved' || !item.productName?.trim() || !item.platformTargets?.length) {
      report.skipped++;
      continue;
    }
    try {
      const category = categories.find((entry) => entry.id === item.categoryId)?.name ?? 'SEM_CATEGORIA';
      const productKey = item.productName.trim().toLocaleLowerCase();
      const sequence = orderedVideos.filter((entry) => entry.productName?.trim().toLocaleLowerCase() === productKey)
        .findIndex((entry) => entry.id === item.id) + 1;
      const folder = exportFolderName(item.productName, item.id, Math.max(sequence, 1));
      const video = await readLibraryFile(item.path);

      const files = item.platformTargets.flatMap((target) => {
        const platformText = item.platformContent?.[target];
        const caption = [platformText?.caption?.trim() || item.caption?.trim(), platformText?.hashtags?.trim() || item.hashtags?.trim()]
          .filter(Boolean).join('\n\n');
        const path = 'SHOPEE/' + platformFolders[target] + '/' + safeFolder(category) + '/' + folder;
        const planned = [
          { path: path + '/video.' + safeExtension(item.ext), data: video },
          { path: path + '/legenda_e_hashtags.txt', data: new Blob([caption || 'Legenda ainda não preenchida.'], { type: 'text/plain;charset=utf-8' }) },
        ];
        const affiliateLink = platformText?.affiliateLink?.trim() || item.affiliateLink?.trim();
        if (affiliateLink) planned.push({
          path: path + '/link_afiliado.txt',
          data: new Blob([affiliateLink], { type: 'text/plain;charset=utf-8' }),
        });
        return planned;
      });

      const conflicts: string[] = [];
      for (const file of files) if (await exportFileExists(file.path)) conflicts.push(file.path);
      if (conflicts.length) {
        report.errors.push(item.name + ': já existe conteúdo neste destino; nenhum arquivo foi substituído (' + conflicts.join(', ') + ').');
        continue;
      }
      let written = 0;
      try {
        for (const file of files) {
          await writeExportFile(file.path, file.data);
          written++;
        }
        report.exported += item.platformTargets.length;
      } catch (error) {
        report.errors.push(item.name + ': falha após ' + written + ' de ' + files.length + ' arquivos; os arquivos já copiados foram mantidos e nenhum foi sobrescrito. ' + (error instanceof Error ? error.message : ''));
      }
    } catch (error) {
      report.errors.push(item.name + ': ' + (error instanceof Error ? error.message : 'falha ao exportar'));
    }
  }
  return report;
}
