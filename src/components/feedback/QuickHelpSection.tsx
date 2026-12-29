import { useState } from 'react';
import { IconChevronDown } from '../../design/icons';
import { SectionHead } from '../../design/SectionHead';

const HELP_ITEMS: readonly { id: string; question: string; answer: string }[] =
  [
    {
      id: 'next-match',
      question: 'Wie finde ich mein nächstes Spiel?',
      answer:
        'Tippe auf „Teams“ und wähle oben in der Leiste deine Mannschaft. Mit „Mein Team“ merkst du sie dir. Das nächste Spiel steht dann direkt groß auf der Tafel, mit Datum, Uhrzeit und Weg zur Halle.',
    },
    {
      id: 'match-state',
      question: 'Woran erkenne ich den Stand eines Spiels?',
      answer:
        'Zwei Zahlen auf den Karten zeigen ein Ergebnis; die Zahl des Verlierers ist grau. Tag und Monat (oder die Uhrzeit) zeigen ein kommendes Spiel. Gelbe Linien bedeuten ein laufendes Spiel, zwei Striche ein fehlendes Ergebnis („Offen“), das Wort „Verlegt“ ein verlegtes Spiel und leere Rahmen ein abgesagtes Spiel.',
    },
    {
      id: 'schedule-views',
      question: 'Wo finde ich alle Spiele, das Wochenende und die Hallen?',
      answer:
        'Unter „Spielplan“ wechselst du zwischen Karten, Liste, Kalender, Wochenende und Hallen. Dort kannst du nach Altersklasse, Mannschaft, Heim- oder Auswärtsspielen und nach Status filtern und Termine als Kalenderdatei (.ics) herunterladen.',
    },
    {
      id: 'live-day',
      question: 'Wie verfolge ich einen Spieltag live?',
      answer:
        'Der Bereich „Live“ zeigt alle Spiele von heute, laufende Begegnungen in Echtzeit ganz oben. Ist heute kein Spiel, siehst du „Heute ist spielfrei“ mit Countdown zum nächsten Aufschlag und den letzten Ergebnissen. „Teilen“ öffnet das Teilen-Menü deines Handys mit dem Zuschauer-Link (oder kopiert ihn). Offizielle Ergebnisse werden täglich gegen 7:00 und 22:30 Uhr, sonntags auch gegen 20:30 Uhr mit dbv.turnier.de abgeglichen.',
    },
    {
      id: 'captain-score',
      question: 'Wie trage ich als Kapitän ein Ergebnis ein?',
      answer:
        'Tippe oben auf das Schloss und gib die Team-PIN ein. Öffne danach das Spiel im Spielplan oder unter „Live“. Über „Aufstellung“ trägst du Spieler ein (eingetippte Namen werden auch ohne „Übernehmen“ gesichert) oder sendest dem Gegner einen Gegner-Link nur für seine Namen. Zum Zählen tippst du auf eine Disziplin: Punkte zählen, direkt eingeben, Rückgängig, Kampflos oder Notiz (höchstens 300 Zeichen). Vor dem Löschen von Daten oder Ändern eines Ergebnisses von turnier.de fragt die App nach. Ohne Internet warten Eingaben auf dem Gerät und werden später automatisch gesendet. Unter „Weitere Optionen (Backup / Kampflos)“ liegen Gesamt-Kampflos, Backup, „Begegnung zurücksetzen“ und „Browser-Cache leeren“.',
    },
    {
      id: 'report-pdf',
      question: 'Wie funktioniert der Spielbericht mit Unterschrift und PDF?',
      answer:
        'Als Zuschauer tippst du im Spiel auf „Als PDF“ und lädst den Bogen direkt herunter. Im Kapitän-Modus öffnet sich zuerst der Spielbericht: Fehlende Angaben und offene Spiele werden angezeigt; bei abgesagten Spielen oder Gesamt-Kampflos wird kein Bericht ausgefüllt (SpO § 46). Ein Protestvorbehalt lässt sich sofort vor Spielende unterschreiben – fest sind danach nur Grund und Uhrzeit, die Ergebnisse bleiben offen. Ändert sich das Spiel nach den Bericht-Unterschriften, warnt die App und behält die unterschriebene Fassung bei, bis du die neuen Daten übernimmst. Unterschriften bleiben nur auf diesem Gerät und im PDF und lassen sich nach Rückfrage löschen.',
    },
    {
      id: 'lineup-planner',
      question: 'Wie nutze ich den Aufstellungs-Planer?',
      answer:
        'Wähle unter „Teams“ deine Mannschaft und öffne „Planer“ (für Mini-Teams gibt es keinen Planer – nutze dort die Meldeliste oder die Eingabe direkt im Spiel). Dein Plan bleibt auf diesem Gerät gespeichert. Die App prüft die wichtigsten BLV-NRW-Regeln, einschließlich gleicher Platzziffernsumme im Herrendoppel (dann spielt der bestplatzierte Herr im 1. HD). Einsätze in anderen Mannschaften und die Spielberechtigung prüft die App nicht. In der Meldeliste stehen zusätzlich eingesetzte Spieler aus anderen Mannschaften.',
    },
    {
      id: 'install-app',
      question: 'Wie installiere ich BVM Liga auf dem Handy?',
      answer:
        'Auf Android tippst du auf den Hinweis „Installieren“ oder im Browser-Menü auf „App installieren“. Auf dem iPhone tippst du in Safari auf „Teilen“ und wählst „Zum Home-Bildschirm“. Danach startet BVM Liga direkt über das Vereinswappen.',
    },
  ];

/** Short FAQ matching the current "Zähltafel" design. */
export function QuickHelpSection() {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section
      id="dokumentation"
      className="court-section"
      aria-labelledby="quick-help-title"
    >
      <SectionHead id="quick-help-title" title="Kurze Hilfe" />
      <ul className="faq-list">
        {HELP_ITEMS.map((item) => {
          const isOpen = openIds.has(item.id);
          const panelId = `faq-${item.id}`;
          return (
            <li key={item.id} className="faq-item">
              <button
                type="button"
                className="faq-item__q"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(item.id)}
              >
                <span>{item.question}</span>
                <IconChevronDown />
              </button>
              {isOpen && (
                <p id={panelId} className="faq-item__a">
                  {item.answer}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
