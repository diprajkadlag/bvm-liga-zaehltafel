# Design "Zähltafel" for BVM Liga

## The idea

On the umpire's table in every German sports hall stands a Zähltafel: two stacks of thick number cards on a ring binding.
A person turns a card, and the hall knows the score. The app is this object on a badminton court. The number cards are the
only loud part. The rest is a quiet floor with white lines. A reader knows the state of a match without reading a word:

| What hangs there | Meaning |
| --- | --- |
| Two cards with digits (the loser's digit is grey) | played |
| A card with the day, a card with the month | still to come |
| One wide card with the time (small "Uhr" below) | coming match today, or under a day heading |
| Two cards with digits, yellow court lines | live: a captain tapped "Live", or it is the day of the match and one game has a result |
| Two cards with a dash (or the digits so far) | "Offen": time is over, the result is missing or not complete |
| Two empty frames, no card | "Abgesagt" |
| A grey floor instead of a green one | archive season |

## Colours (`src/design/tokens.css`)

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--mat`, `--mat-deep` | #0F5B53, #0A423C | #0A1E1B, #04100E | floor; bars and slots |
| `--line` | #FFFFFF | #6F8B84 | court lines, always one width |
| `--on-mat`, `--on-mat-quiet` | #FFFFFF, #CDE2DC | #F0F4F2, #A5BBB5 | text on the floor |
| `--stock`, `--stock-low`, `--stock-edge` | #F5F6F3, #E4E7E1, #9FACA5 | #E3E6E0, #D1D5CE, #7C8983 | upper half, lower half, hard edge of a card |
| `--ink`, `--ink-quiet`, `--ink-faded` | #000000, #46504C, #7A8580 | #000000, #46504C, #6B7671 | print on card stock |
| `--plate`, `--on-plate`, `--on-plate-quiet` | as card stock and ink | #16312C, #F0F4F2, #A5BBB5 | name plates, fields, long text |
| `--bvm`, `--bvm-low` | #930404, #7C0303 | the same | the BVM side, always with a card-stock margin |
| `--live` | #FFC800 with black print | the same | live, and nothing else |

Crimson has almost the same brightness as the floor. Therefore each crimson area has a margin of card stock around it.
Results are words ("Sieg", "Niederlage"), never red and green.

## Type (`src/design/fonts`, 36 kB, licence OFL)

One family: DINish, an open version of the letters on German road signs. One file holds all widths (75 to 100) and weights
(400 to 900). Capitals and digits sit exactly in the middle of their line, so no part needs a correction. A scaled system
fallback (`DINish Ersatz`) matches its width so lines do not jump before the font loads.

- Digits on cards: width 78 to 84, weight 900. On time cards the time fills the card and "Uhr" is at most a third of its size.
- Headings, 34 px on a phone and 52 px on a desktop: width 78, weight 800. Section headings: 24 and 28 px.
- Names of teams and players, 17 px: width 80, weight 700. The loser has weight 500. Long team names wrap cleanly and hyphenate only words over 8 letters; they are never cut with "…".
- Text, 16 px: width 100, weight 400. Small text, 14 px. Nothing is smaller than 13 px.
- Numbers in columns use figures of equal width (`tabular-nums`).

## Space and lines

Steps: 4, 8, 12, 16, 24, 32, 48, 64 px. Page margin: 12 px below 360 px, 16 px on phones, 24 px on tablets, 32 px on
desktop. Every page fits from 280 px wide without sideways scrolling. Card corners: 4 % of the width. Plates, buttons and
fields: 3 px. On a real court each line is 40 mm wide and the court is 6.10 m wide, so a line is 0.66 % of a phone screen
(2.6 px), and 4 px on a desktop. There is no second line width.

## Layout rules

```
Phone                                Desktop
 deep bar: crest, season, captain     deep bar: crest, pages, season, captain
 ==o=o==o=o==o=o== boundary line      ==o=o==o=o==o=o==o=o==o=o==o=o==o=o==
  [5] [6] [7] [J1]  choice: team/day   [1] [2] [3] ... choice of team or day
 Heading                              Heading                       tabs
 names    |    names                  ===================||================
 ==o==o===|===o==o== service line      names   |  names  ||  name plates in
  [ 2 ]   |   [ 6 ]  the board        ==o==o===|==o==o== ||  their slots, or
 =================== next section      [ 2 ]   |  [ 6 ]  ||  the other matches
```

1. Cards hang with their rings on a line. A line without cards separates two things. No line is decoration.
2. The vertical centre line separates home (left) from guest (right), in the board, in every list of matches and in the games of a match.
3. Home names stand right-aligned at the centre line, guest names left-aligned. Everything else is left-aligned.
4. One big board per page. It shows the most important match and stands in the first view.
5. No boxes around content. Text stands on the floor, dense numbers stand on plates.
6. The dark footer reaches the bottom edge of the page, also behind the phone navigation bar.
7. Two-column desktop pages balance their columns (or keep a scrolling right column sticky on the screen).
8. Spielplan opens at today or the next matchday with one button `Frühere Spiele (N)` above; expanding it keeps the screen from jumping, and "Back" returns to the same place. Halls with a match stand under "Hier wird gespielt", all others at the end under "Weitere Hallen".
9. Teams keeps the team cards clean without a next match. The roster tab is called "Meldeliste" from 430 px ("Kader" below, with heading "Meldeliste") and shows players from other teams below the own team.

## Shared parts (`src/design`)

| Part | Rule |
| --- | --- |
| `NumberCard`, `LeafCard`, `TieCards` | `TieCards` picks digits, date, time, dash or frame from the match. Never build a score by hand. |
| `MatchBoard`, `Board`, `MatchFacts` | The big board. Full width on a phone, facts beside it on wide screens. Only here cards turn at page load. |
| `MatchList`, `MatchRow` | Each match in a list. `MatchList` draws the centre line. Add a day or month heading, not a box. |
| `DisciplineList`, `DisciplineRow` | One of the games: players left and right, sets on the centre line; running sets hang on yellow cards. |
| `HangRail` | The choice at the top of a page: teams or days. The chosen card is larger and hangs lower. |
| `SlotBoard`, `SlotColumnSelect`, `SlotZone` | Tables. The place number is painted on the board, the plate slides in. The BVM plate is crimson. |
| `SectionHead`, `Tabs`, `Chips` | A heading with at most one action. Plates in a deep slot, the chosen one is light. |
| `Button`, `LinkButton`, `ExternalButton`, `IconButton` | A thick card with a hard edge, or a white-line button. At least 44 px. |
| `Field`, `SelectField`, `Switch`, `Notice` | Light plates with a visible label above or beside them. |
| `Dialog`, `useDialogA11y` | A sheet of card stock on two rings. Traps focus and closes the topmost dialog on Escape or phone Back without external animation libraries. |
| `LoadingState`, `EmptyState`, `ErrorState` | Blank cards with plain German text saying what happened and what to do next. |
| `StatusTag`, `TeamMark`, `Sheet` | A word on a small plate. The number of a team. A light sheet for long legal text. |

## Scorer and captain screens (`src/components/captain`, `src/design/captain.css`)

- **PIN dialog (`CaptainPinModal`)**: card-stock sheet on two rings. Numeric club PINs turn small cards with a large thumb keypad; text PINs show a standard field.
- **Toolbar (`CaptainToolbar`)**: lives directly on the hall floor on the match page. Status (`Geplant`, `Live`, `Beendet`) is one tap, the next main step is the largest button, and backup, full-match walkover, remarks and reset stay folded under `Weitere Optionen (Backup / Kampflos)`.
- **Lineup wizard (`LineupWizardModal`) and scorer (`CourtScorerDrawer`)**: open as a full-screen `Stage` on the hall floor.
  - `Zählen`: two huge `NumberCard`s fill the lower half of the screen. A tap turns a point forward, `Punkt zurück` steps back, `Rückgängig` undoes the last tap, and the swap button flips sides.
  - `Eingeben`: set cards beside a `0`–`30` number wall (or keyboard input).
  - `Spieler`: splits discipline slots and roster/search picks cleanly so names can be tapped or typed.
  - `Mehr`: retirement, walkover (`21:0, 21:0`), note (up to 300 characters) and reset, asking before deleting entered sets or changing official turnier.de results.
- **Opponent link (`OpponentLineupShareModal` & `OpponentLineupPanel`)**: lets the guest team enter only its own player names via `?guestLineup=…` on the hall floor, with reuse buttons for players playing two games.

## Match report and signature (`src/components/report`, `src/design/report.css`)

- **Report dialog (`MatchReportModal`)**: card-stock sheet with four numbered steps (`1 Prüfen`, `2 Heim`, `3 Gast`, `4 PDF`) and a mini Zähltafel score strip. Shows missing fields, open games, and the SpO § 46 notice when a match does not take place. Remarks, substitutes, optional play order and protest details sit in Step 1; both captains sign in Step 2; PDF download or share follows in Step 4. If match data change after signing, the dialog keeps the signed version and warns until the captain confirms taking over the new data.
- **Signature screen (`SignatureScreen`)**: opens full-screen as a blank card of the Zähltafel hanging on two rings. On upright phones the card turns sideways so a finger has room to sign along the fold. Handles multi-touch palm rejection and stylus priority, asks before discarding drawn strokes, and stores signatures only on the device and in the PDF.

## Help and legal pages (`FeedbackPage`, `QuickHelpSection`, `ImpressumPage`, `DatenschutzPage`)

- **Feedback & Kurze Hilfe (`/feedback`)**: form (`Nachricht schreiben`) and feedback list (`Alle Rückmeldungen`) stand side by side on desktop. Below them spans `Kurze Hilfe` (`#dokumentation`), reached from `"Anleitung"` in the footer, as expandable plain-language Q&A (two columns on desktop) covering finding matches, reading cards, Spielplan views, Live, captain scoring, report/PDF, planner and app installation.
- **Impressum & Datenschutz (`/impressum`, `/datenschutz`)**: quiet header with `< Zurück zu Live` link, followed by readable legal text on a light `Sheet`.

## Motion

One movement: the upper half of a card falls over the lower half (0.5 s, home first, then guest). It runs once for the board
at page load, and later only when a value changes. A finger can move a button or open a dialog. Nothing else moves. With
"reduced motion" the new number is there at once. No external animation or icon library is bundled.

## What not to do

- No soft shadows, gradients, blur or shine. A card has one hard edge below it, nothing more.
- No rows of boxes, no pill shapes, no thin grey lines, no second accent colour.
- No capital-letter labels, no dots between facts, no arrows after links, no emoji. Write a short sentence or use two lines.
- No yellow for warnings or buttons. No crimson for errors or for other teams.
- No rings or holes on plates and buttons: only number cards hang.
- No digits on cards for a time or a table place. Digits on a pair of cards always mean a score.
