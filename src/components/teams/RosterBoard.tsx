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
  isOwnTeam = true,
  level = 3,
}: {
  id: string;
  title: string;
  players: RankedRosterEntry[];
  total: number;
  records: Map<string, PlayerRecordSummary>;
  playerNameMode: PlayerNameMode;
  isOwnTeam?: boolean;
  level?: 2 | 3;
}) {
  return (
    <section className="court-section" aria-labelledby={id}>
      <SectionHead
        id={id}
        title={title}
        level={level}
        action={
          <span className="t-quiet t-num">
            {players.length === total ? total : `${players.length} von ${total}`}
          </span>
        }
      />
      <div className="court-pad pb-5">
        {players.length === 0 ? (
          <p className="t-quiet">
            {total === 0
              ? 'Hier ist niemand gemeldet.'
              : 'Keine aktiven Einträge in dieser Liste.'}
          </p>
        ) : (
          <SlotBoard caption={`Meldeliste ${title}, Reihenfolge der Rangliste`}>
            <thead>
              <tr>
                {isOwnTeam && (
                  <th scope="col" className="slot-board__place">
                    <span className="visually-hidden">Platz in der Mannschaft</span>
                  </th>
                )}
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
                    {isOwnTeam && (
                      <td className="slot-board__place">{player.teamLocalRank}</td>
                    )}
                    <th scope="row" className="slot-board__name" lang="de">
                      <span className="block">
                        {formatPlayerName(fullName, playerNameMode)}
                      </span>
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

/** The official list of players of a team, plus players from other teams who played for it. */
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
  const otherMen = roster?.fromOtherTeams?.men ?? [];
  const otherWomen = roster?.fromOtherTeams?.women ?? [];
  const allOwn = [...men, ...women];
  const hasOther = otherMen.length + otherWomen.length > 0;
  const inactive = [...men, ...women, ...otherMen, ...otherWomen].filter(
    (player) => !player.aktiv,
  ).length;
  const visible = (list: RankedRosterEntry[]) =>
    activeOnly ? list.filter((player) => player.aktiv) : list;
  const isYouth = team.category === 'jugend';
  const menTitle = isYouth ? 'Jungen' : 'Herren';
  const womenTitle = isYouth ? 'Mädchen' : 'Damen';
  const example = allOwn[0];

  if (allOwn.length === 0) {
    return (
      <section className="court-section" aria-labelledby="roster-title">
        <SectionHead id="roster-title" title="Meldeliste" />
        <EmptyState title="Keine Meldeliste gespeichert">
          <p>
            Die Meldeliste von {team.shortName} liegt an einer anderen Stelle, zum
            Beispiel im Portal der Bundesliga.
          </p>
        </EmptyState>
      </section>
    );
  }

  const visibleMen = visible(men);
  const visibleWomen = visible(women);
  const visibleOtherMen = visible(otherMen);
  const visibleOtherWomen = visible(otherWomen);
  const shared = { records, playerNameMode };

  // Keep desktop columns balanced (< 300 px difference):
  // - If own columns are skewed and "other teams" fits under the shorter column, stack it there.
  // - If one side is much longer without enough entries to balance it, render stacked full-width.
  const otherRowsEstimate =
    visibleOtherMen.length +
    visibleOtherWomen.length +
    (otherMen.length > 0 && otherWomen.length > 0 ? 4 : 2);
  const rawDiff = visibleMen.length - visibleWomen.length;
  const putOtherInRight =
    hasOther &&
    rawDiff >= 4 &&
    Math.abs(visibleMen.length - (visibleWomen.length + otherRowsEstimate)) <= 5;
  const putOtherInLeft =
    hasOther &&
    rawDiff <= -4 &&
    Math.abs(visibleWomen.length - (visibleMen.length + otherRowsEstimate)) <= 5;
  const useTwoColsOwn =
    putOtherInRight || putOtherInLeft || Math.abs(rawDiff) <= 5;

  const otherSection = hasOther && (
    <section className="court-section" aria-labelledby="roster-other">
      <SectionHead id="roster-other" title="Spieler aus anderen Mannschaften" />
      <p className="court-pad t-small t-quiet -mt-1 pb-4">
        In einem anderen Team gemeldet, aber für dieses Team im Einsatz.
      </p>
      {!putOtherInRight &&
      !putOtherInLeft &&
      otherMen.length > 0 &&
      otherWomen.length > 0 &&
      Math.abs(visibleOtherMen.length - visibleOtherWomen.length) <= 5 ? (
        <div className="court-split" data-equal="">
          <div>
            <RosterTable
              id="roster-other-men"
              title={menTitle}
              players={visibleOtherMen}
              total={otherMen.length}
              isOwnTeam={false}
              {...shared}
            />
          </div>
          <div className="court-side">
            <RosterTable
              id="roster-other-women"
              title={womenTitle}
              players={visibleOtherWomen}
              total={otherWomen.length}
              isOwnTeam={false}
              {...shared}
            />
          </div>
        </div>
      ) : (
        <>
          {otherMen.length > 0 && (
            <RosterTable
              id="roster-other-men"
              title={menTitle}
              players={visibleOtherMen}
              total={otherMen.length}
              isOwnTeam={false}
              {...shared}
            />
          )}
          {otherWomen.length > 0 && (
            <RosterTable
              id="roster-other-women"
              title={womenTitle}
              players={visibleOtherWomen}
              total={otherWomen.length}
              isOwnTeam={false}
              {...shared}
            />
          )}
        </>
      )}
    </section>
  );

  return (
    <>
      <section className="court-section" aria-labelledby="roster-title">
        <SectionHead
          id="roster-title"
          title="Meldeliste"
          action={
            <LinkButton kind="line" to={plannerLink} replace>
              Aufstellung planen
            </LinkButton>
          }
        />
        <div className="court-pad flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-4">
          <p className="t-small t-quiet max-w-prose">
            {example &&
              `Der Rang ${example.rangCode} heißt: gemeldet für Mannschaft ${example.teamNumber}, Platz ${example.vrlRank} in der Rangliste des Vereins. S:N heißt Siege zu Niederlagen.`}
          </p>
          {inactive > 0 && (
            <Switch checked={!activeOnly} onChange={(on) => setActiveOnly(!on)}>
              {countText(inactive, 'nicht aktiven Eintrag', 'nicht aktive Einträge')} zeigen
            </Switch>
          )}
        </div>
      </section>

      {useTwoColsOwn ? (
        <div className="court-split" data-equal="">
          <div>
            <RosterTable
              id="roster-men"
              title={menTitle}
              players={visibleMen}
              total={men.length}
              {...shared}
            />
            {putOtherInLeft && otherSection}
          </div>
          <div className="court-side">
            <RosterTable
              id="roster-women"
              title={womenTitle}
              players={visibleWomen}
              total={women.length}
              {...shared}
            />
            {putOtherInRight && otherSection}
          </div>
        </div>
      ) : (
        <>
          <RosterTable
            id="roster-men"
            title={menTitle}
            players={visibleMen}
            total={men.length}
            {...shared}
          />
          <RosterTable
            id="roster-women"
            title={womenTitle}
            players={visibleWomen}
            total={women.length}
            {...shared}
          />
        </>
      )}

      {!putOtherInRight && !putOtherInLeft && otherSection}
    </>
  );
}
