import { useState } from 'react';
import { Sidebar } from './layout/Sidebar';
import { Header } from './layout/Header';
import { Overview } from './pages/Overview';
import { Library } from './pages/Library';
import { Settings } from './pages/Settings';
import { ModulePage } from './pages/ModulePage';
import { Guide } from './pages/Guide';
import { Help } from './pages/Help';
import { NAV_ITEMS, type PageId } from './config/nav';
import { loadSetting, saveSetting } from './services/settings';
import type { TranslationKey } from './i18n/pt';

const MODULE_DESC: Partial<Record<PageId, TranslationKey>> = {
  reports: 'mod.reports',
};

const ACTIVE_PAGES: PageId[] = ['overview', 'guide', 'library', 'reports', 'help', 'settings'];

export default function App() {
  const [page, setPage] = useState<PageId>('overview');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showMascot, setShowMascotState] = useState<boolean>(() => loadSetting('showMascot', true));
  const setShowMascot = (v: boolean) => { setShowMascotState(v); saveSetting('showMascot', v); };
  const navigate = (requested: PageId) => {
    setPage(ACTIVE_PAGES.includes(requested) ? requested : 'library');
    setMenuOpen(false);
  };
  const titleKey = NAV_ITEMS.find((n) => n.id === page)?.labelKey ?? 'nav.library';

  let content;
  if (page === 'overview') content = <Overview showMascot={showMascot} onHideMascot={() => setShowMascot(false)} onNavigate={navigate} />;
  else if (page === 'library') content = <Library />;
  else if (page === 'guide') content = <Guide onNavigate={navigate} />;
  else if (page === 'help') content = <Help onNavigate={navigate} />;
  else if (page === 'settings') content = <Settings showMascot={showMascot} onToggleMascot={setShowMascot} />;
  else content = <ModulePage descKey={MODULE_DESC[page] ?? 'mod.reports'} />;

  return (
    <div className="app">
      <Sidebar current={page} onNavigate={navigate} open={menuOpen} />
      {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
      <div className="main">
        <Header titleKey={titleKey} onMenu={() => setMenuOpen(true)} />
        <main className="content">{content}</main>
      </div>
    </div>
  );
}
