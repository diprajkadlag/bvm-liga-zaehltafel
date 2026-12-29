import { HangRail } from '../../design/HangRail';
import { LeafCard, NumberCard } from '../../design/NumberCard';
import { getTeamCode } from '../../design/TeamMark';
import type { Team } from '../../types/domain';

/** The choice of the team: the whole club, the adults, the youth. */
export function TeamRail({
  teams,
  currentId,
  getLink,
}: {
  teams: Team[];
  currentId: string;
  getLink: (teamId: string) => string;
}) {
  const firstYouthId = teams.find((team) => team.category === 'jugend')?.id;
  return (
    <HangRail
      label="Mannschaft wählen"
      items={[
        {
          key: 'all',
          label: 'Alle Mannschaften',
          to: getLink('all'),
          current: currentId === 'all',
          card: <LeafCard top="Alle" bottom="Teams" rings />,
        },
        ...teams.map((team) => ({
          key: team.id,
          label: `${team.shortName}, ${team.division}`,
          to: getLink(team.id),
          current: team.id === currentId,
          startsGroup: team.id === firstYouthId || team.id === teams[0]?.id,
          card: <NumberCard value={getTeamCode(team)} tone="bvm" rings />,
        })),
      ]}
    />
  );
}
