import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import { useTheme } from '../../context/ThemeContext';
import { IconButton } from '../../design/Button';
import {
  IconFeedback,
  IconLive,
  IconLock,
  IconMoon,
  IconSchedule,
  IconSun,
  IconTeams,
  IconUnlock,
} from '../../design/icons';
import { PREVIEW_NOTE } from '../../design/preview';
import { isRunning } from '../../design/tieView';
import { ClubLogo } from '../brand/ClubLogo';
import { InstallAppBanner } from '../pwa/InstallAppBanner';
import { LegalFooter } from './LegalFooter';
import { SeasonSwitcher } from './SeasonSwitcher';
import { SyncStatus } from './SyncStatus';
import { useIsPageSlow, usePageChange } from './usePageChange';

type PageId = 'teams' | 'live' | 'spielplan' | 'feedback';

/** Name of each page for the window title and for the screen reader */
const PAGE_NAMES: Record<string, string> = {
  live: 'Live',
  spielplan: 'Spielplan',
  match: 'Spielbericht',
  feedback: 'Feedback',
  impressum: 'Impressum',
  datenschutz: 'Datenschutz',
};

const PAGES = [
  { id: 'teams', to: '/teams', label: 'Teams', Icon: IconTeams },
  { id: 'live', to: '/live', label: 'Live', Icon: IconLive },
  { id: 'spielplan', to: '/spielplan', label: 'Spielplan', Icon: IconSchedule },
  { id: 'feedback', to: '/feedback', label: 'Feedback', Icon: IconFeedback },
] as const;

function getActivePage(path: string): PageId | null {
  if (path === '/' || path.startsWith('/teams')) return 'teams';
  if (path.startsWith('/live')) return 'live';
  if (path.startsWith('/spielplan') || path.startsWith('/match')) {
    return 'spielplan';
  }
  if (path.startsWith('/feedback')) return 'feedback';
  return null;
}

/** Colours the browser bar like the header, in light, dark and archive mode. */
function useFloor(isArchivedSeason: boolean, theme: string) {
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-archive', isArchivedSeason);
    // The theme context writes its own colour first, so wait one frame
    const frame = window.requestAnimationFrame(() => {
      const color = getComputedStyle(root).getPropertyValue('--mat-deep').trim();
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', color);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isArchivedSeason, theme]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const {
    ties,
    adapterMode,
    syncStatus,
    pendingCount,
    currentSeason,
    isArchivedSeason,
    withSeasonParam,
  } = useLeagueData();
  const { isUnlocked, openPinModal, lock } = useCaptainAuth();
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const activePage = getActivePage(pathname);

  const [, section = '', tieId = ''] = pathname.split('/');
  const openedTie =
    section === 'match' ? ties.find((t) => t.id === tieId) : undefined;
  const pageName = openedTie
    ? `${openedTie.homeTeamName} – ${openedTie.awayTeamName}`
    : (PAGE_NAMES[section] ?? 'Mannschaften');

  useFloor(isArchivedSeason, theme);
  usePageChange(mainRef, pageName);
  const isPageSlow = useIsPageSlow();

  const liveCount = useMemo(
    () => ties.filter((tie) => isRunning(tie)).length,
    [ties],
  );

  return (
    <div className="app">
      <button
        type="button"
        className="btn skip-link no-print"
        onClick={() => mainRef.current?.focus()}
      >
        Zum Inhalt
      </button>

      <div className="preview-line no-print">
        <div className="court preview-line__inner">
          {PREVIEW_NOTE && <span>{PREVIEW_NOTE}</span>}
          <SyncStatus
            status={syncStatus}
            adapterMode={adapterMode}
            pendingCount={pendingCount}
          />
        </div>
      </div>

      <header className="app-bar no-print">
        <div className="court app-bar__inner">
          <Link to={withSeasonParam('/teams')} className="app-bar__brand">
            <ClubLogo size="md" className="h-9 w-9 lg:h-11 lg:w-11" />
            <span className="app-bar__word">BVM Liga</span>
          </Link>

          <nav aria-label="Seiten" className="page-nav">
            <ul className="page-nav__list">
              {PAGES.map(({ id, to, label, Icon }) => (
                <li key={id}>
                  <Link
                    to={withSeasonParam(to)}
                    className="page-nav__link"
                    aria-current={activePage === id ? 'page' : undefined}
                  >
                    <Icon />
                    <span>{label}</span>
                    {id === 'live' && liveCount > 0 && (
                      <span className="page-nav__live">
                        {liveCount}
                        <span className="visually-hidden">
                          {liveCount === 1 ? ' Spiel läuft' : ' Spiele laufen'}
                        </span>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <SeasonSwitcher />

          {!isArchivedSeason && (
            <button
              type="button"
              className="captain-btn"
              data-on={isUnlocked || undefined}
              aria-pressed={isUnlocked}
              aria-label="Kapitän-Modus"
              title={
                isUnlocked
                  ? 'Kapitän-Modus beenden'
                  : 'Kapitän-Modus: Aufstellung und Ergebnis eingeben'
              }
              onClick={() => (isUnlocked ? lock() : openPinModal())}
            >
              {isUnlocked ? <IconUnlock /> : <IconLock />}
              <span className="max-lg:hidden">Kapitän</span>
            </button>
          )}

          <IconButton
            label={
              theme === 'dark'
                ? 'Helles Design aktivieren'
                : 'Dunkles Design aktivieren'
            }
            icon={theme === 'dark' ? <IconSun /> : <IconMoon />}
            onClick={toggleTheme}
          />
        </div>
      </header>

      {isArchivedSeason && (
        <div className="strip no-print" role="status">
          <div className="court strip__inner">
            <span>Archiv: {currentSeason.label}. Nur zum Lesen.</span>
          </div>
        </div>
      )}

      {isUnlocked && (
        <div className="strip no-print" data-kind="captain">
          <div className="court strip__inner">
            <span role="status">
              {syncStatus === 'offline_queued' && pendingCount > 0
                ? `Kein Internet: ${
                    pendingCount === 1
                      ? '1 Eintrag wartet hier und wird'
                      : `${pendingCount} Einträge warten hier und werden`
                  } später gesendet.`
                : 'Kapitän-Modus: Spiel öffnen und zählen.'}
            </span>
            <button
              type="button"
              className="t-link min-h-11 shrink-0 px-1 font-bold"
              onClick={lock}
            >
              Sperren
            </button>
          </div>
        </div>
      )}

      {isPageSlow && (
        <div className="strip no-print" role="status">
          <div className="court strip__inner">
            <span>Seite wird geladen …</span>
          </div>
        </div>
      )}

      <main
        ref={mainRef}
        tabIndex={-1}
        aria-label={pageName}
        className="app__main"
      >
        {children}
      </main>

      <LegalFooter />
      <InstallAppBanner />
    </div>
  );
}
