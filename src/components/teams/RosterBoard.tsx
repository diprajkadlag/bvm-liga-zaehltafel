import { useMemo, useState } from 'react';
import { LinkButton } from '../../design/Button';
import { Switch } from '../../design/Field';
import { SectionHead } from '../../design/SectionHead';
import { SlotBoard } from '../../design/SlotBoard';
import { EmptyState } from '../../design/States';
import { countText } from '../../design/tieView';
import { formatPlayerName } from '../../domain/privacy';
import type {
  PlayerNameMode,
  RankedRosterEntry,
  Team,
  TeamRoster,
  Tie,
} from '../../types/domain';
import { buildPlayerRecordMap, type PlayerRecordSummary } from '../../utils/playerStats';

function RosterTable({
  id,
  title,
  players,
  total,
  records,
  playerNameMode,
}: {
  id: string;
  title: string;
  players: RankedRosterEntry[];
  total: number;
  records: Map<string, PlayerRecordSummary>;
  playerNameMode: PlayerNameMode;
}) {
  return (
    <section className="court-section" aria-labelledby={id}>
      <SectionHead
        id={id}
        title={title}
        action={
          <span className="t-quiet t-num">
            {players.length === total ? total : `${players.length} von ${total}`}
          </span>
        }
      />
      <div className="court-pad pb-5">
        {players.length === 0 ? (
          <p className="t-quiet">Hier ist niemand gemeldet.</p>
        ) : (
          <SlotBoard caption={`${title}, Reihenfolge der Rangliste`}>
            <thead>
              <tr>
                <th scope="col" className="slot-board__place">
                  <span className="visually-hidden">Platz in der Mannschaft</span>
                </th>
                <th scope="col" className="slot-board__name">
                  Name
                </th>
                <th scope="col">Rang</th>
                <th scope="col">S:N</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => {
                const fullName = player.name || `${player.firstName} ${player.lastName}`;
                const record =
                  records.get(fullName) ??
                  records.get(`${player.firstName} ${player.lastName}`);
                const details = [!player.aktiv && 'nicht aktiv', player.bemerkungen]
                  .filter(Boolean)
                  .join(', ');
                return (
                  <tr key={player.id}>
                    <td className="slot-board__place">{player.teamLocalRank}</td>
                    <th scope="row" className="slot-board__name">
                      <span className="block">{formatPlayerName(fullName, playerNameMode)}</span>
                      {details && <span className="slot-board__details">{details}</span>}
                    </th>
                    <td className="slot-board__quiet">{player.rangCode}</td>
                    <td className="slot-board__main">
                      {record ? (
                        `${record.wins}:${record.losses}`
                      ) : (
                        <span className="slot-board__quiet font-normal">–</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </SlotBoard>
        )}
      </div>
    </section>
  );
}

/** The official list of players of a team, men and women side by side. */
export function RosterBoard({
  roster,
  team,
  ties,
  playerNameMode,
  plannerLink,
}: {
  roster: TeamRoster | undefined;
  team: Team;
  ties: Tie[];
  playerNameMode: PlayerNameMode;
  plannerLink: string;
}) {
  const [activeOnly, setActiveOnly] = useState(true);
  const records = useMemo(() => buildPlayerRecordMap(ties, team.id), [ties, team.id]);

  const men = roster?.men ?? [];
  const women = roster?.women ?? [];
  const all = [...men, ...women];
  const inactive = all.filter((player) => !player.aktiv).length;
  const visible = (list: RankedRosterEntry[]) =>
    activeOnly ? list.filter((player) => player.aktiv) : list;
  const isYouth = team.category === 'jugend';
  const example = all[0];

  if (all.length === 0) {
    return (
      <div className="court-section">
        <EmptyState title="Kein Kader gespeichert">
          <p>
            Die Meldeliste von {team.shortName} liegt an einer anderen Stelle, zum
            Beispiel im Portal der Bundesliga.
          </p>
        </EmptyState>
      </div>
    );
  }

  const shared = { records, playerNameMode };

  return (
    <>
      <div className="court-section court-pad flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
        <p className="t-small t-quiet max-w-prose">
          {example &&
            `Der Rang ${example.rangCode} heißt: gemeldet für Mannschaft ${example.teamNumber}, Platz ${example.vrlRank} in der Rangliste des Vereins. S:N heißt Siege zu Niederlagen.`}
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {inactive > 0 && (
            <Switch checked={!activeOnly} onChange={(on) => setActiveOnly(!on)}>
              {countText(inactive, 'nicht aktiven Eintrag', 'nicht aktive Einträge')} zeigen
            </Switch>
          )}
          <LinkButton kind="line" to={plannerLink} replace>
            Aufstellung planen
          </LinkButton>
        </div>
      </div>
      <div className="court-split" data-equal="">
        <div>
          <RosterTable
            id="roster-men"
            title={isYouth ? 'Jungen' : 'Herren'}
            players={visible(men)}
            total={men.length}
            {...shared}
          />
        </div>
        <div className="court-side">
          <RosterTable
            id="roster-women"
            title={isYouth ? 'Mädchen' : 'Damen'}
            players={visible(women)}
            total={women.length}
            {...shared}
          />
        </div>
      </div>
    </>
  );
}
