import { useLeagueData } from '../../context/LeagueDataContext';

/** Choice of the season in the header. An archive season has a grey floor. */
export function SeasonSwitcher() {
  const { seasons, seasonId, selectSeason } = useLeagueData();

  if (seasons.length <= 1) return null;

  return (
    <select
      aria-label="Saison wählen"
      value={seasonId}
      onChange={(event) => selectSeason(event.target.value)}
      className="season-select"
    >
      {seasons.map((season) => (
        <option key={season.id} value={season.id}>
          {season.shortLabel}
        </option>
      ))}
    </select>
  );
}
