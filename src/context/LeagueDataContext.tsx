import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { createDataAdapter } from '../services/data/dataAdapter';
import {
  DEFAULT_SEASON_ID,
  DEFAULT_SEASON_MANIFEST,
} from '../services/data/localAdapter';
import { onWorkerMessage } from '../services/pwa/workerMessages';
import { removeReport } from '../services/report/reportStorage';
import type {
  ClubConfig,
  DisciplineCode,
  DisciplineMatch,
  Hall,
  SeasonManifestEntry,
  Team,
  TeamRoster,
  TeamStandings,
  Tie,
} from '../types/domain';
import type {
  AdapterMode,
  ImportResult,
  LeagueDataset,
  SyncStatus,
} from '../types/sync';

const MY_TEAM_STORAGE_KEY = 'bvm_zaehl_my_team_v1';

// An installed app can stay open for days and must still show new results
const REFRESH_AFTER_MS = 10 * 60_000;
const REFRESH_CHECK_MS = 5 * 60_000;

function readStoredMyTeamId(): string | null {
  try {
    const raw = localStorage.getItem(MY_TEAM_STORAGE_KEY)?.trim();
    return raw ? raw : null;
  } catch {
    return null;
  }
}

/** The lineup planner starts again for a new roster object, so keep equal ones. */
function keepEqualRosters(
  shown: TeamRoster[],
  loaded: TeamRoster[],
): TeamRoster[] {
  const known = new Map(shown.map((r) => [JSON.stringify(r), r]));
  return loaded.map((r) => known.get(JSON.stringify(r)) ?? r);
}

interface LeagueDataContextValue {
  loading: boolean;
  error: string | null;
  clubConfig: ClubConfig | null;
  seasons: SeasonManifestEntry[];
  currentSeason: SeasonManifestEntry;
  seasonId: string;
  isArchivedSeason: boolean;
  selectSeason: (nextSeasonId: string) => void;
  withSeasonParam: (to: string) => string;
  myTeamId: string | null;
  myTeam: Team | undefined;
  setMyTeamId: (teamId: string | null) => void;
  venues: Hall[];
  venuesById: Map<string, Hall>;
  halls: Hall[];
  hallsById: Map<string, Hall>;
  teams: Team[];
  teamsById: Map<string, Team>;
  ties: Tie[];
  standings: TeamStandings[];
  standingsByTeamId: Map<string, TeamStandings>;
  rosters: TeamRoster[];
  rostersByTeamId: Map<string, TeamRoster>;
  adapterMode: AdapterMode;
  syncStatus: SyncStatus;
  pendingCount: number;
  saveTie: (tie: Tie) => Promise<{ tie: Tie; status: SyncStatus }>;
  saveDiscipline: (
    tie: Tie,
    code: DisciplineCode,
    discipline: DisciplineMatch,
  ) => Promise<{ tie: Tie; status: SyncStatus }>;
  exportTiesJson: () => string;
  importTiesJson: (rawJson: string) => Promise<ImportResult>;
  /** Removes the own entry of a match, so that the official state shows again. */
  resetTie: (tieId: string) => Promise<SyncStatus>;
  resetLocalOverrides: () => Promise<void>;
  reload: () => Promise<void>;
}

const LeagueDataContext = createContext<LeagueDataContextValue | null>(null);

/** The season in the address, e.g. `#/spielplan?season=2025-26`. */
function getSeasonOfAddress(): string | null {
  const [, query] = window.location.hash.split('?');
  return new URLSearchParams(query).get('season');
}

function appendSeasonQuery(
  to: string,
  seasonId: string,
  isArchived: boolean,
): string {
  if (!isArchived) return to;
  const [pathPart, queryPart = ''] = to.split('?');
  const params = new URLSearchParams(queryPart);
  params.set('season', seasonId);
  const qs = params.toString();
  return qs ? `${pathPart}?${qs}` : pathPart ?? to;
}

function RouterSeasonBridge({
  onUrlSeasonChange,
  children,
}: {
  onUrlSeasonChange: (
    urlSeason: string | null,
    nav: {
      pathname: string;
      search: string;
      navigate: ReturnType<typeof useNavigate>;
    },
  ) => void;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const urlSeason = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('season');
  }, [location.search]);

  useEffect(() => {
    onUrlSeasonChange(urlSeason, {
      pathname: location.pathname,
      search: location.search,
      navigate,
    });
  }, [urlSeason, location.pathname, location.search, navigate, onUrlSeasonChange]);

  return <>{children}</>;
}

export function LeagueDataProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const inRouter = useInRouterContext();
  const adapterRef = useRef(createDataAdapter());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clubConfig, setClubConfig] = useState<ClubConfig | null>(null);
  const [seasons, setSeasons] = useState<SeasonManifestEntry[]>(
    DEFAULT_SEASON_MANIFEST,
  );
  const [selectedSeasonId, setSelectedSeasonId] =
    useState<string>(DEFAULT_SEASON_ID);
  const [myTeamId, setMyTeamIdState] = useState<string | null>(readStoredMyTeamId);
  const [urlSeasonHint, setUrlSeasonHint] = useState<string | null>(null);
  const navBridgeRef = useRef<{
    pathname: string;
    search: string;
    navigate: ReturnType<typeof useNavigate>;
  } | null>(null);

  const [venues, setVenues] = useState<Hall[]>([]);
  const [halls, setHalls] = useState<Hall[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [ties, setTies] = useState<Tie[]>([]);
  const [standings, setStandings] = useState<TeamStandings[]>([]);
  const [rosters, setRosters] = useState<TeamRoster[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [pendingCount, setPendingCount] = useState(0);
  const datasetRef = useRef<LeagueDataset | null>(null);
  const loadedAtRef = useRef(0);
  const hasStoredDataRef = useRef(false);
  const refreshingRef = useRef(false);
  const tiesRef = useRef<Tie[]>([]);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);
  const prevUrlSeasonRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
    };
  }, []);

  const currentSeason = useMemo(() => {
    const found = seasons.find((s) => s.id === selectedSeasonId);
    return found ?? seasons.find((s) => s.status === 'active') ?? seasons[0]!;
  }, [seasons, selectedSeasonId]);

  const seasonId = currentSeason.id;
  const isArchivedSeason = currentSeason.status === 'archived';
  const seasonIdRef = useRef(seasonId);
  const seasonStatusRef = useRef(currentSeason.status);
  seasonIdRef.current = seasonId;
  seasonStatusRef.current = currentSeason.status;

  const commitTies = useCallback((next: Tie[]) => {
    tiesRef.current = next;
    setTies(next);
  }, []);

  const handleUrlSeasonChange = useCallback(
    (
      urlSeason: string | null,
      nav: {
        pathname: string;
        search: string;
        navigate: ReturnType<typeof useNavigate>;
      },
    ) => {
      navBridgeRef.current = nav;
      setUrlSeasonHint(urlSeason);
    },
    [],
  );

  // Sync URL `?season=...` into selectedSeasonId and reset to active when `?season=` is removed
  useEffect(() => {
    const prev = prevUrlSeasonRef.current;
    prevUrlSeasonRef.current = urlSeasonHint;
    if (urlSeasonHint) {
      if (seasons.some((s) => s.id === urlSeasonHint)) {
        setSelectedSeasonId((cur) =>
          cur === urlSeasonHint ? cur : urlSeasonHint,
        );
      }
      return;
    }
    if (prev !== null) {
      const activeSeason =
        seasons.find((s) => s.status === 'active')?.id ?? DEFAULT_SEASON_ID;
      setSelectedSeasonId((cur) => (cur === activeSeason ? cur : activeSeason));
    }
  }, [urlSeasonHint, seasons]);

  /** `null` when the answer is too late, e.g. another season was chosen since. */
  const fetchDataset = useCallback(async (requestedSeasonId?: string) => {
    const seq = loadSeqRef.current;
    hasStoredDataRef.current = false;
    const dataset = await adapterRef.current.loadDataset(requestedSeasonId);
    if (!mountedRef.current || seq !== loadSeqRef.current) return null;
    loadedAtRef.current = Date.now();
    return dataset;
  }, []);

  /** Puts the loaded data on the screen and connects the live results to it. */
  const showDataset = useCallback(
    (dataset: LeagueDataset) => {
      datasetRef.current = dataset;
      setSeasons(dataset.seasons);
      setClubConfig(dataset.clubConfig);
      setVenues(dataset.venues);
      setHalls(dataset.halls);
      setTeams(dataset.teams);
      setStandings(dataset.standings);
      setRosters((shown) => keepEqualRosters(shown, dataset.rosters));

      let active = true;
      // After a refresh the new connection starts with "idle". The badge keeps
      // the old status until the new connection knows more.
      let keepStatus = unsubscribeRef.current !== null;
      unsubscribeRef.current?.();
      const stop = adapterRef.current.subscribeTies(
        dataset.ties,
        (nextTies, status) => {
          if (!active) return;
          commitTies(nextTies);
          keepStatus &&= status === 'idle';
          if (!keepStatus) setSyncStatus(status);
          setPendingCount(adapterRef.current.getPendingCount(dataset.seasonId));
        },
        (err) => {
          if (!active) return;
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code: unknown }).code)
              : '';
          setSyncStatus(
            code.includes('permission-denied') ||
              code.includes('invalid-argument')
              ? 'sync_error'
              : 'offline_queued',
          );
          setPendingCount(adapterRef.current.getPendingCount(dataset.seasonId));
        },
        dataset.seasonId,
        dataset.season.status,
      );
      unsubscribeRef.current = () => {
        active = false;
        stop();
      };
    },
    [commitTies],
  );

  const lastLoadedSeasonRef = useRef<string | null>(null);
  const load = useCallback(
    async (requestedSeasonId: string = selectedSeasonId) => {
      const seq = ++loadSeqRef.current;
      setLoading(true);
      setError(null);
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;

      try {
        // At the start only seasons.json knows which season is active
        const isStart = !datasetRef.current && !getSeasonOfAddress();
        const dataset = await fetchDataset(
          isStart ? undefined : requestedSeasonId,
        );
        if (!dataset) return;
        showDataset(dataset);
        if (dataset.seasonId !== selectedSeasonId) {
          lastLoadedSeasonRef.current = dataset.seasonId;
          setSelectedSeasonId(dataset.seasonId);
        }
      } catch (err) {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Daten konnten nicht geladen werden.',
        );
        setSyncStatus('sync_error');
      } finally {
        if (mountedRef.current && seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [fetchDataset, showDataset, selectedSeasonId],
  );

  /** Same data again in the background: nobody sees a failed attempt. */
  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    try {
      const dataset = await fetchDataset(seasonIdRef.current);
      if (!dataset || !datasetRef.current) return;
      const isNew =
        JSON.stringify(dataset) !== JSON.stringify(datasetRef.current);
      if (isNew) showDataset(dataset);
    } catch {
      // The next event tries again
    } finally {
      refreshingRef.current = false;
    }
  }, [fetchDataset, showDataset]);

  // Initial load picks up URL `?season=` directly so archived deep links never flash 2026-27 first
  const initialLoadedRef = useRef(false);
  useEffect(() => {
    if (!initialLoadedRef.current) {
      initialLoadedRef.current = true;
      const initialUrlSeason = getSeasonOfAddress();
      const target = initialUrlSeason || DEFAULT_SEASON_ID;
      if (initialUrlSeason && initialUrlSeason !== selectedSeasonId) {
        setSelectedSeasonId(initialUrlSeason);
        return;
      }
      lastLoadedSeasonRef.current = target;
      void load(target);
      return;
    }
    if (lastLoadedSeasonRef.current === selectedSeasonId) return;
    lastLoadedSeasonRef.current = selectedSeasonId;
    void load(selectedSeasonId);
  }, [selectedSeasonId, load]);

  useEffect(() => {
    const handleOffline = () => {
      setSyncStatus((prev) =>
        adapterRef.current.mode === 'firebase' ? 'offline_queued' : prev,
      );
    };
    const handleOnline = () => {
      setSyncStatus((prev) => {
        if (prev !== 'offline_queued') return prev;
        return adapterRef.current.getPendingCount(seasonIdRef.current) > 0
          ? 'offline_queued'
          : adapterRef.current.mode === 'firebase'
            ? 'synced_live'
            : 'saved_local';
      });
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(
    () =>
      onWorkerMessage((message) => {
        if (message.type === 'STORED_DATA') hasStoredDataRef.current = true;
      }),
    [],
  );

  // Look for new data when a person comes back to the app, and from time to time
  useEffect(() => {
    if (loading) return;
    const check = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (error) {
        void load();
        return;
      }
      const isFresh = Date.now() - loadedAtRef.current < REFRESH_AFTER_MS;
      if (!isFresh || hasStoredDataRef.current) void refresh();
    };
    const timer = window.setInterval(check, REFRESH_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, [loading, error, load, refresh]);

  const selectSeason = useCallback(
    (nextSeasonId: string) => {
      const target = seasons.find((s) => s.id === nextSeasonId);
      if (!target || target.id === selectedSeasonId) return;
      setSelectedSeasonId(target.id);

      const bridge = navBridgeRef.current;
      if (bridge) {
        const params = new URLSearchParams(bridge.search);
        if (target.status === 'archived') {
          params.set('season', target.id);
        } else {
          params.delete('season');
        }
        const qs = params.toString();
        const nextPath = bridge.pathname.startsWith('/match')
          ? '/spielplan'
          : bridge.pathname || '/teams';
        bridge.navigate(qs ? `${nextPath}?${qs}` : nextPath, { replace: true });
      }
    },
    [seasons, selectedSeasonId],
  );

  const withSeasonParam = useCallback(
    (to: string) => appendSeasonQuery(to, seasonId, isArchivedSeason),
    [seasonId, isArchivedSeason],
  );

  const venuesById = useMemo(
    () => new Map(venues.map((v) => [v.id, v])),
    [venues],
  );

  const hallsById = useMemo(
    () => new Map(halls.map((h) => [h.id, h])),
    [halls],
  );

  const teamsById = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams],
  );

  const myTeam = useMemo(
    () => (myTeamId ? teamsById.get(myTeamId) : undefined),
    [myTeamId, teamsById],
  );

  const setMyTeamId = useCallback((nextTeamId: string | null) => {
    const normalized = nextTeamId?.trim() || null;
    setMyTeamIdState(normalized);
    try {
      if (normalized) {
        localStorage.setItem(MY_TEAM_STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(MY_TEAM_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota / private mode failures
    }
  }, []);

  const standingsByTeamId = useMemo(
    () => new Map(standings.map((s) => [s.teamId, s])),
    [standings],
  );

  const rostersByTeamId = useMemo(
    () => new Map(rosters.map((r) => [r.teamId, r])),
    [rosters],
  );

  const saveTie = useCallback(
    async (tie: Tie) => {
      if (seasonStatusRef.current === 'archived') {
        throw new Error('Archivierte Saisons sind schreibgeschützt.');
      }
      const latestBase = tiesRef.current.find((t) => t.id === tie.id);
      const shown: Tie = latestBase
        ? { ...tie, revision: Math.max(tie.revision, latestBase.revision) }
        : tie;
      commitTies(tiesRef.current.map((t) => (t.id === shown.id ? shown : t)));
      // With revision and time of `tie` the adapter finds the state that the
      // page had, and stores only what the person changed in it
      const result = await adapterRef.current.saveTie(
        tie,
        seasonIdRef.current,
        seasonStatusRef.current,
      );
      commitTies(
        tiesRef.current.map((t) =>
          t.id === result.tie.id &&
          (result.status === 'sync_error' || result.tie.revision >= t.revision)
            ? result.tie
            : t,
        ),
      );
      setSyncStatus(result.status);
      setPendingCount(adapterRef.current.getPendingCount(seasonIdRef.current));
      return result;
    },
    [commitTies],
  );

  const saveDiscipline = useCallback(
    async (tie: Tie, code: DisciplineCode, discipline: DisciplineMatch) => {
      if (seasonStatusRef.current === 'archived') {
        throw new Error('Archivierte Saisons sind schreibgeschützt.');
      }
      const latestTie = tiesRef.current.find((t) => t.id === tie.id) ?? tie;
      const has = latestTie.disciplines.some((d) => d.code === code);
      const nextDisciplines = has
        ? latestTie.disciplines.map((d) => (d.code === code ? discipline : d))
        : [...latestTie.disciplines, discipline];
      const optimisticTie: Tie = { ...latestTie, disciplines: nextDisciplines };
      commitTies(
        tiesRef.current.map((t) => (t.id === latestTie.id ? optimisticTie : t)),
      );
      const result = await adapterRef.current.saveDiscipline(
        latestTie,
        code,
        discipline,
        seasonIdRef.current,
        seasonStatusRef.current,
      );
      commitTies(
        tiesRef.current.map((t) =>
          t.id === result.tie.id &&
          (result.status === 'sync_error' || result.tie.revision >= t.revision)
            ? result.tie
            : t,
        ),
      );
      setSyncStatus(result.status);
      setPendingCount(adapterRef.current.getPendingCount(seasonIdRef.current));
      return result;
    },
    [commitTies],
  );

  const exportTiesJson = useCallback(
    () => adapterRef.current.exportTiesJson(tiesRef.current),
    [],
  );

  const importTiesJson = useCallback(
    async (rawJson: string): Promise<ImportResult> => {
      const { result, ties: nextTies } = await adapterRef.current.importTiesJson(
        rawJson,
        tiesRef.current,
        seasonIdRef.current,
        seasonStatusRef.current,
      );
      if (result.ok) {
        commitTies(nextTies);
        setSyncStatus('saved_local');
      }
      return result;
    },
    [commitTies],
  );

  const resetTie = useCallback(async (tieId: string) => {
    if (seasonStatusRef.current === 'archived') {
      throw new Error('Archivierte Saisons sind schreibgeschützt.');
    }
    const status = await adapterRef.current.resetTie(tieId);
    if (status !== 'sync_error') {
      removeReport(tieId);
      const official = datasetRef.current?.ties.find((t) => t.id === tieId);
      commitTies(
        tiesRef.current.flatMap((t) =>
          t.id !== tieId ? [t] : official ? [official] : [],
        ),
      );
    }
    setSyncStatus(status);
    setPendingCount(adapterRef.current.getPendingCount(seasonIdRef.current));
    return status;
  }, [commitTies]);

  const resetLocalOverrides = useCallback(async () => {
    await adapterRef.current.resetLocalOverrides(seasonIdRef.current);
    setPendingCount(adapterRef.current.getPendingCount(seasonIdRef.current));
    setSyncStatus('idle');
    await load(seasonIdRef.current);
  }, [load]);

  // Not `seasonIdRef`: after a failed start it is the active season, although
  // the person opened a link to an archived one.
  const reload = useCallback(() => load(), [load]);

  const value = useMemo<LeagueDataContextValue>(
    () => ({
      loading,
      error,
      clubConfig,
      seasons,
      currentSeason,
      seasonId,
      isArchivedSeason,
      selectSeason,
      withSeasonParam,
      myTeamId,
      myTeam,
      setMyTeamId,
      venues,
      venuesById,
      halls,
      hallsById,
      teams,
      teamsById,
      ties,
      standings,
      standingsByTeamId,
      rosters,
      rostersByTeamId,
      adapterMode: adapterRef.current.mode,
      syncStatus,
      pendingCount,
      saveTie,
      saveDiscipline,
      exportTiesJson,
      importTiesJson,
      resetTie,
      resetLocalOverrides,
      reload,
    }),
    [
      loading,
      error,
      clubConfig,
      seasons,
      currentSeason,
      seasonId,
      isArchivedSeason,
      selectSeason,
      withSeasonParam,
      myTeamId,
      myTeam,
      setMyTeamId,
      venues,
      venuesById,
      halls,
      hallsById,
      teams,
      teamsById,
      ties,
      standings,
      standingsByTeamId,
      rosters,
      rostersByTeamId,
      syncStatus,
      pendingCount,
      saveTie,
      saveDiscipline,
      exportTiesJson,
      importTiesJson,
      resetTie,
      resetLocalOverrides,
      reload,
    ],
  );

  return (
    <LeagueDataContext.Provider value={value}>
      {inRouter ? (
        <RouterSeasonBridge onUrlSeasonChange={handleUrlSeasonChange}>
          {children}
        </RouterSeasonBridge>
      ) : (
        children
      )}
    </LeagueDataContext.Provider>
  );
}

export function useLeagueData(): LeagueDataContextValue {
  const ctx = useContext(LeagueDataContext);
  if (!ctx) {
    throw new Error('useLeagueData must be used within LeagueDataProvider');
  }
  return ctx;
}
