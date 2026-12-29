import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { LinkButton } from '../../design/Button';
import { NumberCard } from '../../design/NumberCard';
import { SectionHead } from '../../design/SectionHead';
import { getTeamCode } from '../../design/TeamMark';
import { splitLeague } from '../../design/tieView';
import type { Team } from '../../types/domain';

/** "U15 Bezirksliga Nord 1" → "Bezirksliga": the age group has its own line */
function getLeagueName(team: Team): string {
  return splitLeague(team.division).name.replace(/^(?:U\d+|Jugend|Schüler)\s+/, '');
}

function WallCard({ team, onChoose }: { team: Team; onChoose: () => void }) {
  const { standingsByTeamId, withSeasonParam } = useLeagueData();
  const rows = standingsByTeamId.get(team.id)?.rows ?? [];
  const own = rows.find((row) => row.isBvm);
  const place = own && own.played > 0 ? own.rank : undefined;

  return (
    <li className="card-wall__item">
      <Link
        to={withSeasonParam(`/teams?team=${team.id}`)}
        onClick={onChoose}
        className="card-wall__link"
      >
        <span className="visually-hidden">{team.shortName}, </span>
        <NumberCard value={getTeamCode(team)} tone="bvm" rings />
        <span className="card-wall__text">
          {team.ageGroup && <span className="font-bold">{team.ageGroup}</span>}
          <span>{getLeagueName(team)}</span>
          {place !== undefined && (
            <span className={place === 1 ? 'font-bold' : 't-quiet'}>
              Platz {place}
              <span className="max-md:hidden"> von {rows.length}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

/**
 * All teams of the club as number cards on the wall. On the first visit a tap
 * also stores the team: the app shows it first from then on.
 */
export function TeamWall({ teams }: { teams: Team[] }) {
  const { myTeam, setMyTeamId, withSeasonParam } = useLeagueData();
  const groups = [
    { id: 'senioren', title: 'Senioren' },
    { id: 'jugend', title: 'Jugend' },
  ]
    .map((group) => ({
      ...group,
      teams: teams.filter((team) => team.category === group.id),
    }))
    .filter((group) => group.teams.length > 0);

  return (
    <div className="court court--lined">
      <header className="page-head">
        <div>
          <h1 className="t-h1">
            {myTeam ? 'Alle Mannschaften' : 'Wähle deine Mannschaft'}
          </h1>
          <p>
            {myTeam
              ? `Deine Mannschaft ist ${myTeam.shortName}.`
              : 'Die App zeigt sie dann immer zuerst.'}
          </p>
        </div>
        <LinkButton
          kind="line"
          to={withSeasonParam('/teams?team=all&tab=bilanzen')}
          className="max-md:hidden"
        >
          Bilanzen aller Spieler
        </LinkButton>
      </header>

      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`wall-${group.id}`}>
          <SectionHead id={`wall-${group.id}`} title={group.title} />
          <ul className="card-wall">
            {group.teams.map((team) => (
              <WallCard
                key={team.id}
                team={team}
                onChoose={() => {
                  if (!myTeam) setMyTeamId(team.id);
                }}
              />
            ))}
          </ul>
        </section>
      ))}

      <div className="court-section court-pad py-5 md:hidden">
        <LinkButton kind="line" to={withSeasonParam('/teams?team=all&tab=bilanzen')}>
          Bilanzen aller Spieler
        </LinkButton>
      </div>
    </div>
  );
}
