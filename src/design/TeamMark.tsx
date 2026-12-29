import type { CSSProperties } from 'react';
import { getTeamColor } from '../config/teamColors';
import type { Team } from '../types/domain';
import { NumberCard, type CardSize } from './NumberCard';

/** The code on the card of a team: "7", "J1", "M4" */
export function getTeamCode(team: Pick<Team, 'number' | 'badgeCode'>): string {
  return team.badgeCode ?? String(team.number);
}

/**
 * The number of a team on a small card. Crimson by default. Use `colored` only
 * where many teams stand side by side, for example in the calendar.
 */
export function TeamMark({
  team,
  size = 's',
  colored = false,
}: {
  team: Team;
  size?: CardSize;
  colored?: boolean;
}) {
  const style = colored
    ? ({
        '--c-hi': getTeamColor(team).accentHex,
        '--c-lo': getTeamColor(team).accentHex,
      } as CSSProperties)
    : undefined;
  return (
    <NumberCard value={getTeamCode(team)} tone="bvm" size={size} style={style} />
  );
}
