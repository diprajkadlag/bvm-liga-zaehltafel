# BVM Liga im Design „Zähltafel“

Dieses Projekt zeigt die BVM Liga des 1. BV Mülheim in einem neuen Aussehen. Es ist eine Vorschau. Die echte Seite bleibt, wie sie ist:
<https://diprajkadlag.github.io/bvm-liga/>

**Vorschau ansehen:** <https://diprajkadlag.github.io/bvm-liga-zaehltafel/>

<p>
  <img src="docs/bild-1.webp" width="240" alt="Live-Seite mit den Ergebnissen vom 19. Dezember">
  <img src="docs/bild-2.webp" width="240" alt="Auswahl der Mannschaft">
  <img src="docs/bild-3.webp" width="240" alt="Spielseite, dunkel">
</p>

## Die Idee

Auf dem Schiedsrichtertisch steht in jeder Halle eine Zähltafel: zwei Stapel Zahlenkarten an Ringen. Jemand blättert um, und alle
kennen den Stand. Genau so zeigt diese Seite die Spiele. Die Karten hängen an der Linie eines Badmintonfelds.

| Was dort hängt | Bedeutung |
| --- | --- |
| zwei Karten mit Zahlen | Ergebnis, die Zahl des Siegers ist kräftig |
| Tag und Monat | Das Spiel kommt noch |
| zwei Karten und gelbe Linien | Das Spiel läuft gerade |
| zwei Karten mit Strich | Das Ergebnis fehlt noch |
| zwei leere Rahmen | abgesagt |

Die Regeln für Farben, Schrift und Aufbau stehen in [DESIGN.md](DESIGN.md).

## Was in der Vorschau anders ist

- Die Daten sind vom 28.12.2026. Sie ändern sich nicht.
- Nachnamen sind gekürzt.
- Alles, was jemand einträgt, bleibt nur im eigenen Browser. Andere sehen es nicht.
- Der Spielplan beginnt beim nächsten Spieltag. Ein Knopf darüber zeigt die früheren Spiele.
- Kapitän-Code zum Ausprobieren: `1234`

## Dieses Design auf die echte Seite bringen

Beide Projekte müssen auf dem Computer nebeneinander liegen. Diese Schritte ändern nur das Aussehen. Spieldaten, Datenbank und Kapitän-Code
der echten Seite bleiben.

1. Zeigen, was sich ändert: `node scripts/switch-main.mjs ../bvm-liga`
2. Ändern: `node scripts/switch-main.mjs ../bvm-liga --write`
3. Den Schritten folgen, die das Programm dann nennt.

Zurück zum alten Design geht es mit `git revert -m 1 HEAD`.

## Auf dem eigenen Computer starten

```bash
npm ci
npm run dev
```

Das ist die erste Fassung. Die Feinarbeit und die Tests im Browser folgen.
