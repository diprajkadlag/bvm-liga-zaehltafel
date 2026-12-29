import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { SlotBoard } from '../../design/SlotBoard';
import { TeamMark } from '../../design/TeamMark';
import { computeTeamRecord } from '../../domain/aggregation';
import type { Team } from '../../types/domain';

/** All teams of the club: league, place in the table, wins, draws, losses. */
export function ClubTable({ teams }: { teams: Team[] }) {
  const { ties, standingsByTeamId, withSeasonParam } = useLeagueData();

  const rows = useMemo(
    () =>
      teams.map((team) => {
        const table = standingsByTeamId.get(team.id)?.rows ?? [];
        return {
          team,
          size: table.length,
          place: table.find((row) => row.isBvm)?.rank,
          record: computeTeamRecord(team.id, ties),
        };
      }),
    [teams, standingsByTeamId, ties],
  );

  return (
    <SlotBoard caption="Alle Mannschaften mit Liga, Platz und Bilanz">
      <thead>
        <tr>
          <th scope="col" className="slot-board__place">
            <span className="visually-hidden">Mannschaft</span>
          </th>
          <th scope="col" className="slot-board__name">
            Liga
          </th>
          <th scope="col">Platz</th>
          <th scope="col">
            <abbr title="Siege, Unentschieden, Niederlagen" className="no-underline">
              S-U-N
            </abbr>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ team, size, place, record }) => (
          <tr key={team.id}>
            <td className="slot-board__place">
              <TeamMark team={team} />
            </td>
            <th scope="row" className="slot-board__name">
              <Link
                to={withSeasonParam(`/teams?team=${team.id}`)}
                className="flex min-h-11 items-center"
              >
                <span className="visually-hidden">{team.shortName}, </span>
                {team.division}
              </Link>
            </th>
            <td className="slot-board__main">
              {place ? (
                <>
                  {place}. <span className="slot-board__quiet font-normal">von {size}</span>
                </>
              ) : (
                '–'
              )}
            </td>
            <td>
              {record.played > 0
                ? `${record.wins}-${record.draws}-${record.losses}`
                : '–'}
            </td>
          </tr>
        ))}
      </tbody>
    </SlotBoard>
  );
}
