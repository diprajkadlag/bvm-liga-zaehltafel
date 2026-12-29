import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { loadSeasonComments } from '../services/data/localAdapter';
import type { SeasonComments } from '../types/domain';
import { useLeagueData } from './LeagueDataContext';

const NO_COMMENTS: SeasonComments = { matchUrl: '', comments: {} };

const OfficialCommentsContext = createContext(NO_COMMENTS);

/**
 * Comments from turnier.de for the matches of the chosen season. They load
 * after the match data, so they do not delay the first page.
 */
export function OfficialCommentsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { seasonId, teams } = useLeagueData();
  const [loaded, setLoaded] = useState({ seasonId: '', data: NO_COMMENTS });

  // `teams` is a new list after each load of the season data. The comments
  // then load again, too.
  useEffect(() => {
    if (teams.length === 0) return;
    let active = true;
    void loadSeasonComments(seasonId).then((data) => {
      if (active && data) setLoaded({ seasonId, data });
    });
    return () => {
      active = false;
    };
  }, [seasonId, teams]);

  return (
    <OfficialCommentsContext.Provider
      value={loaded.seasonId === seasonId ? loaded.data : NO_COMMENTS}
    >
      {children}
    </OfficialCommentsContext.Provider>
  );
}

export function useOfficialComments(): SeasonComments {
  return useContext(OfficialCommentsContext);
}
