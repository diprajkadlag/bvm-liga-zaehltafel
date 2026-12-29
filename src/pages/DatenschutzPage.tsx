import { Link } from 'react-router-dom';
import { useLeagueData } from '../context/LeagueDataContext';
import { IconChevronDown } from '../design/icons';
import '../design/report.css';
import { Sheet } from '../design/Sheet';

export function DatenschutzPage() {
  const { adapterMode, clubConfig, withSeasonParam } = useLeagueData();

  return (
    <div className="court court--lined">
      <header className="legal-head">
        <Link
          to={withSeasonParam('/live')}
          className="report-text-btn legal-head__back"
        >
          <IconChevronDown className="rotate-90" />
          Zurück zum Matchcenter
        </Link>
        <h1 className="t-h1" lang="de">
          Datenschutzerklärung
        </h1>
        <p className="t-quiet">
          Informationen zur Verarbeitung personenbezogener Daten gemäß DSGVO —
          Vorlage
        </p>
      </header>

      <article className="court-section">
        <Sheet className="legal-sheet">
          <div className="legal-prose">
            <section>
              <h2 className="t-h3">1. Verantwortliche Stelle</h2>
              <p>
                [Vereinsname / Betreiber], [Adresse], E-Mail:{' '}
                [datenschutz@beispiel-verein.de].
              </p>
            </section>

            <section>
              <h2 className="t-h3">2. Hosting über GitHub Pages</h2>
              <p>
                Diese Anwendung wird als statische Website über GitHub Pages
                (GitHub Inc., USA) bereitgestellt. Beim Aufruf können technisch
                notwendige Verbindungsdaten (z. B. IP-Adresse, Zeitpunkt,
                Browsertyp) in Server-Logs verarbeitet werden.
              </p>
            </section>

            <section>
              <h2 className="t-h3">
                3. Cookies, Tracking &amp; lokaler Speicher (localStorage)
              </h2>
              <p>
                BVM Liga setzt{' '}
                <strong>keine Werbe- oder Analyse-Cookies</strong> ein. Im
                lokalen Speicher Ihres Browsers (<code>localStorage</code> /{' '}
                <code>sessionStorage</code> / Cache) liegen nur Daten, die die
                App für ihre Funktionen braucht: Einstellungen (Design, Farben,
                „Mein Team“), Seiten und Spieldaten für die Nutzung ohne
                Internet, die Anmeldung und die Eingaben im Kapitän-Modus
                (Ergebnisse, geplante Aufstellungen, Gegner-Links), eine
                Aufstellung aus dem Gegner-Link, Bemerkungen und Unterschriften
                zum Spielbericht sowie Name und Einträge aus dem
                Feedback-Bereich.
              </p>
            </section>

            <section>
              <h2 className="t-h3">
                4. Anzeige von Spielernamen &amp; Meldelisten-Daten
              </h2>
              <p>
                Aktuelle Namensanzeige:{' '}
                <strong>
                  {clubConfig?.privacy.playerNameMode === 'firstNameInitial'
                    ? 'Abgekürzte Vornamen (z. B. L. Weber)'
                    : 'Vollständige Namen (z. B. Lukas Weber)'}
                </strong>
                . Sensible Meldelisten-Felder (<strong>Spieler-ID</strong> und{' '}
                <strong>Geburtsjahr</strong>, insbesondere bei
                Jugendspielerinnen und -spielern) werden von dieser App weder
                gespeichert noch angezeigt. Kommentare zu Begegnungen übernimmt
                die App von dbv.turnier.de. Telefonnummern und E-Mail-Adressen
                lässt sie dabei weg.
              </p>
            </section>

            <section>
              <h2 className="t-h3">
                5. Optionales Echtzeit-Backend (Firebase Firestore) &amp;
                Feedback
              </h2>
              <p>
                Aktueller Modus:{' '}
                <strong>
                  {adapterMode === 'firebase'
                    ? 'Cloud Live-Sync aktiv (Google Firebase Firestore)'
                    : 'Lokal-Modus aktiv (keine externe Datenbank)'}
                </strong>
                . Wird Firebase Firestore konfiguriert, erfolgt die
                Live-Synchronisation von Spielergebnissen, Gegner-Aufstellungen
                und des öffentlichen Feedback-Boards über Infrastruktur der
                Google Ireland Limited / Google LLC. Einträge im Bereich{' '}
                <strong>Feedback &amp; More</strong> (Name, Kategorie,
                Nachricht) sind für alle Besucher sichtbar.
              </p>
            </section>

            <section>
              <h2 className="t-h3">
                6. Externe Links, PDF-Erstellung &amp; Unterschriften
              </h2>
              <p>
                Der PDF-Spielbericht wird vollständig lokal in Ihrem Browser
                erzeugt (keine Serverübertragung). Unterschriften der
                Mannschaftsführer stehen nur in diesem Browser und im PDF. Die
                App überträgt sie nicht. Sie lassen sich im Spielbericht wieder
                löschen. Erst beim aktiven Anklicken eines Links zu Google Maps,
                turnier.de oder WhatsApp verlassen Sie diese Seite.
              </p>
            </section>

            <div className="legal-cross">
              <Link
                to={withSeasonParam('/impressum')}
                className="report-text-btn t-link"
              >
                Zum Impressum
              </Link>
            </div>
          </div>
        </Sheet>
      </article>
    </div>
  );
}
