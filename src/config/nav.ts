import type { TranslationKey } from '../i18n/pt';

export type PageId = 'overview' | 'guide' | 'library' | 'captions' | 'pairing' | 'calculator' | 'schedule' | 'publishing' | 'autopilot' | 'networks' | 'shopee' | 'reports' | 'goodmorning' | 'help' | 'settings';
export interface NavItem { id: PageId; labelKey: TranslationKey; }

/** Menu principal do XFLUX como biblioteca inteligente; módulos de publicação e redes não fazem parte deste fluxo. */
export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', labelKey: 'nav.overview' },
  { id: 'guide', labelKey: 'nav.guide' },
  { id: 'library', labelKey: 'nav.library' },
  { id: 'reports', labelKey: 'nav.reports' },
  { id: 'help', labelKey: 'nav.help' },
  { id: 'settings', labelKey: 'nav.settings' },
];
