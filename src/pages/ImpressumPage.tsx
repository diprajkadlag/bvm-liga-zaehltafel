import { Link } from 'react-router-dom';
import { useLeagueData } from '../context/LeagueDataContext';
import { IconChevronDown } from '../design/icons';
import '../design/report.css';
import { Sheet } from '../design/Sheet';

export function ImpressumPage() {
  const { withSeasonParam } = useLeagueData();

  return (
    <div className="court court--lined">
      <header className="legal-head">
        <Link
          to={withSeasonParam('/live')}
          className="report-text-btn legal-head__back"
        >
          <IconChevronDown className="rotate-90" />
          Zurück zu Live
        </Link>
        <h1 className="t-h1" lang="de">
          Impressum
        </h1>
        <p className="t-quiet">
          Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz) – Vorlage für den
          Verein / Betreiber
        </p>
      </header>

      <article className="court-section">
        <Sheet className="legal-sheet">
          <div className="legal-prose">
            <section>
              <h2 className="t-h3">Verantwortlich für den Inhalt</h2>
              <p>
                [Vereinsname / z. B. 1. Badminton-Verein Mülheim an der Ruhr e.
                V.]
                <br />
                [Straße und Hausnummer]
                <br />
                [PLZ Ort, z. B. 45468 Mülheim an der Ruhr]
              </p>
            </section>

            <section>
              <h2 className="t-h3">Vertreten durch</h2>
              <p>[Vorstand / Mannschaftsverantwortliche Person]</p>
            </section>

            <section>
              <h2 className="t-h3">Kontakt</h2>
              <p>
                E-Mail: [kontakt@beispiel-verein.de]
                <br />
                Telefon: [optional]
              </p>
            </section>

            <section>
              <h2 className="t-h3">Vereinsregister</h2>
              <p>
                Registergericht: [Amtsgericht]
                <br />
                Registernummer: [VR-Nummer]
              </p>
            </section>

            <div className="legal-note">
              <strong>Hinweis für den Betreiber:</strong> Bitte ersetzen Sie
              alle in eckigen Klammern gesetzten Platzhalter vor der
              öffentlichen Nutzung durch die offiziellen Angaben des Vereins
              oder der verantwortlichen Person.
            </div>

            <div className="legal-cross">
              <Link
                to={withSeasonParam('/datenschutz')}
                className="report-text-btn t-link"
              >
                Zur Datenschutzerklärung
              </Link>
            </div>
          </div>
        </Sheet>
      </article>
    </div>
  );
}
