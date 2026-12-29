import { useMemo } from 'react';
import { SelectField } from '../../design/Field';
import {
  sortTeamsCanonical,
  type CategoryFilter,
  type Team,
} from '../../types/domain';

interface TeamSelectorDropdownProps {
  teams: Team[];
  selectedCategory: CategoryFilter;
  selectedTeam: string;
  allowAll?: boolean;
  hideLabel?: boolean;
  className?: string;
  onChange: (teamId: string) => void;
}

/** Native team selector in Zähltafel look, grouped into Senioren and Jugend. */
export function TeamSelectorDropdown({
  teams,
  selectedCategory,
  selectedTeam,
  allowAll = true,
  hideLabel = false,
  className = '',
  onChange,
}: TeamSelectorDropdownProps) {
  const orderedTeams = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const seniorTeams = useMemo(
    () => orderedTeams.filter((t) => t.category === 'senioren'),
    [orderedTeams],
  );
  const youthTeams = useMemo(
    () => orderedTeams.filter((t) => t.category === 'jugend'),
    [orderedTeams],
  );

  const allLabel =
    selectedCategory === 'senioren'
      ? 'Alle Senioren'
      : selectedCategory === 'jugend'
        ? 'Alle Jugend'
        : 'Alle Mannschaften';

  const showGrouped =
    selectedCategory === 'all' &&
    seniorTeams.length > 0 &&
    youthTeams.length > 0;

  return (
    <SelectField
      label="Mannschaft wählen"
      hideLabel={hideLabel}
      value={selectedTeam}
      onChange={(event) => onChange(event.target.value)}
      className={className}
    >
      {allowAll && <option value="all">{allLabel}</option>}
      {showGrouped ? (
        <>
          <optgroup label="Senioren">
            {seniorTeams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.shortName}, {team.division}
              </option>
            ))}
          </optgroup>
          <optgroup label="Jugend">
            {youthTeams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.shortName}, {team.division}
              </option>
            ))}
          </optgroup>
        </>
      ) : (
        orderedTeams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.shortName}, {team.division}
          </option>
        ))
      )}
    </SelectField>
  );
}
