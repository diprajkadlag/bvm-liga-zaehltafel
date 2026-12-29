import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { clubConfig as brandConfig } from '../../config/clubConfig';
import { useLeagueData } from '../../context/LeagueDataContext';
import { usePwaInstall } from '../../context/PwaInstallContext';
import {
  formatGermanSyncStamp,
  getLatestSyncTimestamp,
} from '../../domain/timezone';

/** Where the numbers come from, how fresh they are, and the legal pages. */
export function LegalFooter() {
  const {
    adapterMode,
    clubConfig,
    currentSeason,
    isArchivedSeason,
    standings,
    ties,
    withSeasonParam,
  } = useLeagueData();
  const { canPromptInstall, isIosSafari, isInstalled, promptInstall, openIosHelp } =
    usePwaInstall();
  const clubName = clubConfig?.clubName ?? brandConfig.clubName;
  const showInstall = !isInstalled && (canPromptInstall || isIosSafari);

  // Entries of a captain do not come from turnier.de
  const stamp = useMemo(() => {
    const official = ties.filter((tie) => tie.syncSource === 'github-sync');
    const iso = getLatestSyncTimestamp([standings, official]);
    return iso ? formatGermanSyncStamp(iso) : null;
  }, [standings, ties]);

  return (
    <footer className="app-footer no-print">
      <div className="court app-footer__inner">
        <div className="grid gap-1">
          <p className="t-h3 text-on-mat">
            {clubName}, {currentSeason.label}
          </p>
          <p className="t-num">
            {stamp ? `Stand dbv.turnier.de: ${stamp} Uhr` : 'Quelle: dbv.turnier.de'}
          </p>
          <p>
            {isArchivedSeason
              ? 'Diese Saison ist abgeschlossen.'
              : 'Abgleich: täglich gegen 7:00 und 22:30 Uhr, sonntags auch gegen 20:30 Uhr.'}
          </p>
          <p>
            {adapterMode === 'firebase'
              ? 'Eingaben der Kapitäne sehen alle sofort.'
              : 'Eingaben eines Kapitäns bleiben auf seinem Gerät.'}
          </p>
        </div>
        <nav aria-label="Rechtliches" className="app-footer__links">
          {showInstall && (
            <button
              type="button"
              className="t-link"
              onClick={() =>
                canPromptInstall ? void promptInstall() : openIosHelp()
              }
            >
              App installieren
            </button>
          )}
          <Link className="t-link" to={withSeasonParam('/feedback')}>
            Feedback
          </Link>
          <Link
            className="t-link"
            to={withSeasonParam('/feedback?section=dokumentation')}
          >
            Anleitung
          </Link>
          <Link className="t-link" to={withSeasonParam('/impressum')}>
            Impressum
          </Link>
          <Link className="t-link" to={withSeasonParam('/datenschutz')}>
            Datenschutz
          </Link>
        </nav>
      </div>
    </footer>
  );
}
