import { Button } from '../../design/Button';
import { IconCheck } from '../../design/icons';
import { MAX_NOTE_LENGTH } from '../../domain/schemas';
import type { DisciplineOutcome } from '../../types/domain';
import { IconUndo } from './captainIcons';
import { getSet, isRetired, isWalkover, type SideNames } from './scoreWords';
import type { Scorer } from './useScorer';

/** From this length on the captain sees how many characters are left. */
const NOTE_HINT_FROM = 250;

interface Case {
  outcome: DisciplineOutcome | 'regular';
  title: string;
  text: string;
}

function getCases({ home, away }: SideNames): Case[] {
  return [
    { outcome: 'regular', title: 'Normal gespielt', text: 'Die Sätze entscheiden.' },
    {
      outcome: 'home_retired',
      title: `${home} gibt auf`,
      text: `${away} gewinnt. Die Punkte bis dahin bleiben stehen.`,
    },
    {
      outcome: 'away_retired',
      title: `${away} gibt auf`,
      text: `${home} gewinnt. Die Punkte bis dahin bleiben stehen.`,
    },
    {
      outcome: 'home_walkover_win',
      title: 'Kampflos für Heim (21:0, 21:0)',
      text: `${away} tritt nicht an. Gezählte Punkte fallen weg.`,
    },
    {
      outcome: 'away_walkover_win',
      title: 'Kampflos für Gast (0:21, 0:21)',
      text: `${home} tritt nicht an. Gezählte Punkte fallen weg.`,
    },
    {
      outcome: 'double_walkover',
      title: 'Beidseitig kampflos (0:0)',
      text: 'Beide treten nicht an. Das Spiel zählt 0:0.',
    },
  ];
}

/** Everything that is rare: somebody gave up, somebody is missing, a remark, a new start. */
export function ScorerMore({ scorer, names }: { scorer: Scorer; names: SideNames }) {
  const { draft, undoText } = scorer;
  const { outcome, note, sets } = draft;
  const chosen = isWalkover(outcome) || isRetired(outcome) ? outcome : 'regular';
  const last = getSet(sets, Math.max(0, sets.length - 1));
  const proposal = `Aufgabe bei ${last.home}:${last.away}`;

  const noteLength = note?.length ?? 0;
  const noteHint =
    noteLength >= MAX_NOTE_LENGTH
      ? `Höchstens ${MAX_NOTE_LENGTH} Zeichen.`
      : noteLength >= NOTE_HINT_FROM
        ? `Noch ${MAX_NOTE_LENGTH - noteLength} Zeichen möglich.`
        : null;

  return (
    <div className="extras">
      <section aria-labelledby="scorer-cases">
        <h3 id="scorer-cases" className="t-h3">
          Wie wurde das Spiel entschieden?
        </h3>
        <div className="case-list" role="group" aria-labelledby="scorer-cases">
          {getCases(names).map((item) => {
            const isChosen = item.outcome === chosen;
            return (
              <button
                key={item.outcome}
                type="button"
                className="case"
                aria-pressed={isChosen}
                onClick={() => {
                  if (!isChosen) scorer.setOutcome(item.outcome, `Eingetragen: ${item.title}.`);
                }}
              >
                <span className="case__text">
                  <span className="case__title">{item.title}</span>
                  <span className="case__result">{item.text}</span>
                </span>
                {isChosen && <IconCheck />}
              </button>
            );
          })}
        </div>
      </section>

      <section className="extras__note">
        <div className="field">
          {/* The hint stands above the field: below it a phone keyboard hides it */}
          <div className="extras__note-head">
            <label htmlFor="discipline-note-input" className="field__label">
              Notiz (optional)
            </label>
            <p
              id="discipline-note-hint"
              role="status"
              className="extras__note-hint"
            >
              {noteHint}
            </p>
          </div>
          <input
            id="discipline-note-input"
            type="text"
            className="field__control"
            value={note ?? ''}
            maxLength={MAX_NOTE_LENGTH}
            aria-describedby="discipline-note-hint"
            placeholder="z. B. Aufgabe bei 11:14"
            enterKeyHint="done"
            onChange={(event) => scorer.setNote(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </div>
        {isRetired(outcome) && !note && sets.length > 0 && (
          <Button kind="line" onClick={() => scorer.setNote(proposal)}>
            „{proposal}“ übernehmen
          </Button>
        )}
      </section>

      <section className="extras__reset">
        <p>Neu anfangen: Alle Punkte und die Notiz fallen weg. Die Namen bleiben.</p>
        <Button
          kind="line"
          disabled={sets.length === 0 && outcome === 'pending' && !note}
          onClick={() => scorer.reset('Das Spiel steht wieder auf Anfang.')}
        >
          Zurücksetzen (Offen)
        </Button>
      </section>

      <div className="extras__undo" role="status">
        {undoText && (
          <div className="undo-plate on-plate">
            <span>{undoText}</span>
            <Button kind="line" icon={<IconUndo />} onClick={() => scorer.takeBack()}>
              Rückgängig
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
