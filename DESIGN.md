# Design "Zähltafel" for BVM Liga

## The idea

On the umpire's table in every German sports hall stands a Zähltafel: two stacks of thick number cards on a ring binding.
A person turns a card, and the hall knows the score. The app is this object on a badminton court. The number cards are the
only loud part. The rest is a quiet floor with white lines. A reader knows the state of a match without reading a word:

| What hangs there | Meaning |
| --- | --- |
| Two cards with digits (the loser's digit is grey) | played |
| A card with the day, a card with the month | still to come |
| Two cards with digits, yellow court lines | live |
| Two cards with a dash | "Offen": time is over, the result is missing |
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
(400 to 900). Capitals and digits sit exactly in the middle of their line, so no part needs a correction.

- Digits on cards: width 78 to 84, weight 900. The digit fills three quarters of the card.
- Headings, 34 px on a phone and 52 px on a desktop: width 78, weight 800. Section headings: 24 and 28 px.
- Names of teams and players, 17 px: width 80, weight 700. The loser has weight 500.
- Text, 16 px: width 100, weight 400. Small text, 14 px. Nothing is smaller than 13 px.
- Numbers in columns use figures of equal width (the default in the app).

## Space and lines

Steps: 4, 8, 12, 16, 24, 32, 48, 64 px. Page margin: 16 px (phone), 24 px (tablet), 32 px (desktop). Card corners: 4 % of
the width. Plates, buttons and fields: 3 px. On a real court each line is 40 mm wide and the court is 6.10 m wide, so a line
is 0.66 % of a phone screen (2.6 px), and 4 px on a desktop. There is no second line width.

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
2. The vertical centre line separates home (left) from guest (right), in the board and through every list of matches.
3. Home names stand right-aligned at the centre line, guest names left-aligned. Everything else is left-aligned.
4. One big board per page. It shows the most important match and stands in the first view.
5. No boxes around content. Text stands on the floor, dense numbers stand on plates.
6. The order of each page follows the questions: next match, last results, live score, table, players.

## Shared parts (`src/design`)

| Part | Rule |
| --- | --- |
| `NumberCard`, `TieCards` | `TieCards` picks digits, date, dash or frame from the match. Never build a score by hand. |
| `MatchBoard` | The big board. Full width on a phone. Only here the cards turn at page load. |
| `MatchList`, `MatchRow` | Each match in a list. `MatchList` draws the centre line. Add a day heading, not a box. |
| `DisciplineRow` | One of the eight games: players left and right, sets on the centre line. For the match page. |
| `HangRail` | The choice at the top of a page: teams or days. The chosen card is larger and hangs lower. |
| `SlotBoard`, `SlotPlate` | Tables. The place number is painted on the board, the plate slides in. The BVM plate is crimson. |
| `SectionHead`, `Tabs`, `Chips` | A heading with at most one action. Plates in a deep slot, the chosen one is light. |
| `Button`, `LinkButton`, `IconButton` | A thick card with a hard edge. It goes down when a finger presses it. At least 44 px. |
| `Field`, `SelectField`, `Switch` | A light plate with a visible label above it. |
| `Dialog` | A sheet of card stock on two rings. It keeps the keyboard focus and closes with Escape. |
| `LoadingState`, `EmptyState`, `ErrorState` | Blank cards. The text says what happened and what to do next. |
| `StatusTag`, `TeamMark`, `Sheet` | A word on a small plate. The number of a team. A light sheet for long text. |

The other screens follow from the same object. The calendar is a wall of small cards: only match days have a card. The scorer
is two huge `NumberCard`s in the lower half of the screen: a tap turns one point forward, a small button turns it back.

## Motion

One movement: the upper half of a card falls over the lower half (0.5 s, home first, then guest). It runs once for the board
at page load, and later only when a value changes. A finger can move a button or open a dialog. Nothing else moves. With
"reduced motion" the new number is there at once.

## What not to do

- No soft shadows, gradients, blur or shine. A card has one hard edge below it, nothing more.
- No rows of boxes, no pill shapes, no thin grey lines, no second accent colour.
- No capital-letter labels, no dots between facts, no arrows after links, no emoji. Write a short sentence or use two lines.
- No yellow for warnings or buttons. No crimson for errors or for other teams.
- No rings or holes on plates and buttons: only number cards hang.
- No digits on cards for a time or a table place. Digits on a pair of cards always mean a score.
