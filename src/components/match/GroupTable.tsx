import { Fragment } from 'react';
import { SlotBoard, SlotZone } from '../../design/SlotBoard';
import type { TieView } from '../../design/tieView';
import type { StandingsRow, TeamStandings } from '../../types/domain';
import { TeamClubCrest } from '../brand/TeamClubCrest';

const ZONE_WORDS = { promotion: 'Aufstieg', relegation: 'Abstieg', none: '' } as const;

/** What the match means for the table */
export function describeTableEffect(
  view: TieView,
  rows: StandingsRow[],
  isArchived: boolean,
): string | null {
  const bvm = view.team?.shortName ?? view.bvm.name;
  if (view.state === 'played') {
    if (view.result === 'Unentschieden') return 'Beide Mannschaften haben dafür 1 Punkt bekommen.';
    const winner = view.result === 'Sieg' ? bvm : view.opponent.name;
    return `${winner} hat für den Sieg 2 Punkte bekommen.`;
  }
  if (isArchived) return null;
  const own = rows.find((row) => row.isBvm);
  const other = rows.find((row) => row.teamName === view.opponent.name);
  if (!own || !other || (own.played === 0 && other.played === 0)) return null;
  return `${bvm} steht auf Platz ${own.rank}, ${other.teamName} auf Platz ${other.rank}.`;
}

/**
 * The table of the group. The plates of the two teams of this match are light
 * or crimson, all others stay in the colour of the board.
 */
export function GroupTable({
  standings,
  opponentName,
}: {
  standings: TeamStandings;
  opponentName: string;
}) {
  const rows = standings.rows;
  return (
    <div className="group-table">
      <SlotBoard caption={`Tabelle ${standings.division}`}>
        <thead>
          <tr>
            <th scope="col" className="slot-board__place">
              <span className="visually-hidden">Platz</span>
            </th>
            <th scope="col" className="slot-board__name">
              Mannschaft
            </th>
            <th scope="col">
              <abbr title="Ausgetragene Begegnungen" className="no-underline">
                Sp.
              </abbr>
            </th>
            <th scope="col">Punkte</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const before = i === 0 ? 'none' : (rows[i - 1]?.zone ?? 'none');
            const isOpponent = !row.isBvm && row.teamName === opponentName;
            return (
              <Fragment key={row.teamName}>
                {row.zone !== before && (
                  <SlotZone columns={4}>{ZONE_WORDS[row.zone]}</SlotZone>
                )}
                <tr
                  data-bvm={row.isBvm || undefined}
                  data-opponent={isOpponent || undefined}
                  data-rest={(!row.isBvm && !isOpponent) || undefined}
                >
                  <td className="slot-board__place">{row.rank}</td>
                  <th scope="row" className="slot-board__name" lang="de">
                    <span className="flex items-center gap-2.5">
                      <TeamClubCrest teamName={row.teamName} size="xs" />
                      <span className="group-table__team min-w-0">{row.teamName}</span>
                    </span>
                  </th>
                  <td className="slot-board__quiet">{row.played}</td>
                  <td className="slot-board__main">
                    {row.leaguePointsFor}:{row.leaguePointsAgainst}
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </SlotBoard>
    </div>
  );
}
