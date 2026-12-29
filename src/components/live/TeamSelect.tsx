import { SelectField } from '../../design/Field';
import type { Team } from '../../types/domain';

/** Shows one team or the whole club. */
export function TeamSelect({
  teams,
  value,
  onChange,
}: {
  teams: Team[];
  value: string;
  onChange: (teamId: string) => void;
}) {
  return (
    <SelectField
      label="Mannschaft"
      hideLabel
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="w-full sm:w-64"
    >
      <option value="all">Alle Mannschaften</option>
      {teams.map((team) => (
        <option key={team.id} value={team.id}>
          {team.shortName}, {team.division}
        </option>
      ))}
    </SelectField>
  );
}
