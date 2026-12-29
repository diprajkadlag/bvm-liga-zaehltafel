import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataErrorCard } from '../components/layout/DataErrorCard';
import { useTodayKey } from '../components/live/useTodayKey';
import { CalendarScheduleView } from '../components/schedule/CalendarScheduleView';
import { HallDirectoryView } from '../components/schedule/HallDirectoryView';
import {
  ScheduleKartenList,
  ScheduleListeRows,
} from '../components/schedule/MatchLists';
import {
  ScheduleFilterDialog,
  ScheduleFilters,
  type StatusFilter,
  type VenueFilter,
} from '../components/schedule/ScheduleFilters';
import { ScheduleStandingsSidebar } from '../components/schedule/ScheduleStandingsSidebar';
import {
  buildFilterSummary,
  findAnchorDayIndex,
  groupTiesByDay,
  type ScheduleViewMode,
} from '../components/schedule/scheduleState';
import { WeekendScheduleView } from '../components/schedule/WeekendScheduleView';
import { useLeagueData } from '../context/LeagueDataContext';
import { Button, ExternalButton, IconButton } from '../design/Button';
import { Tabs, type ChoiceOption } from '../design/Choice';
import { HangRail } from '../design/HangRail';
import {
  IconCalendarAdd,
  IconClose,
  IconExternal,
  IconSort,
} from '../design/icons';
import { LeafCard } from '../design/NumberCard';
import '../design/spielplan.css';
import { EmptyState, LoadingState } from '../design/States';
import { countText, getDateParts, isRunning } from '../design/tieView';
import { useMediaQuery } from '../design/useMediaQuery';
import { useNow } from '../design/useNow';
import { sortScheduleTies } from '../domain/scheduleSort';
import { groupTiesByWeekend } from '../domain/weekendGrouping';
import { sortTeamsCanonical, type CategoryFilter } from '../types/domain';
import { buildScheduleIcs, downloadIcsFile } from '../utils/icsExport';

const VIEW_TABS: readonly ChoiceOption<ScheduleViewMode>[] = [
  { value: 'karten', label: 'Karten' },
  { value: 'liste', label: 'Liste' },
  { value: 'kalender', label: 'Kalender' },
  { value: 'wochenende', label: 'Wochenende' },
  { value: 'hallen', label: 'Hallen' },
];

export function SchedulePage() {
  const {
    loading,
    error,
    reload,
    clubConfig,
    currentSeason,
    seasonId,
    isArchivedSeason,
    myTeamId,
    myTeam,
    teams,
    teamsById,
    venuesById,
    halls,
    ties,
    standings,
    standingsByTeamId,
  } = useLeagueData();
  const [searchParams, setSearchParams] = useSearchParams();
  const nowMs = useNow();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const todayKey = useTodayKey();

  const [filterOpen, setFilterOpen] = useState(false);
  const [icsNotice, setIcsNotice] = useState<string | null>(null);

  const rawView = searchParams.get('view') || 'karten';
  const viewMode: ScheduleViewMode =
    rawView === 'liste' ||
    rawView === 'kalender' ||
    rawView === 'wochenende' ||
    rawView === 'hallen'
      ? rawView
      : 'karten';

  const enableYouth = clubConfig?.enableYouthCategory ?? false;
  const hasExplicitCat = searchParams.has('cat');
  const hasExplicitTeam = searchParams.has('team');
  const rawCat = searchParams.get('cat') || 'all';
  const linkedTeam = teamsById.get(searchParams.get('team') ?? '');

  const selectedCategory: CategoryFilter = !enableYouth
    ? 'senioren'
    : hasExplicitCat
      ? rawCat === 'senioren' || rawCat === 'jugend'
        ? rawCat
        : 'all'
      : myTeam
        ? // A link to a team shows this team, also when the favourite is another one
          (linkedTeam ?? myTeam).category
        : 'all';

  // A team that does not play in this season counts as "all teams"
  const selectedTeam = hasExplicitTeam
    ? (linkedTeam?.id ?? 'all')
    : myTeam &&
        (selectedCategory === 'all' || myTeam.category === selectedCategory)
      ? myTeam.id
      : 'all';

  const rawVenue = searchParams.get('venue');
  const selectedVenue: VenueFilter =
    rawVenue === 'home' || rawVenue === 'away' ? rawVenue : 'all';
  const rawStatus = searchParams.get('status');
  const selectedStatus: StatusFilter =
    rawStatus === 'upcoming' || rawStatus === 'completed' ? rawStatus : 'all';

  const wantedDayKey = searchParams.get('day');
  const wantedWeekendKey = searchParams.get('we');

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(searchParams);
      if (value === null) next.delete(key);
      else next.set(key, value);
      if (key === 'team' || key === 'venue' || key === 'status') {
        next.delete('day');
        next.delete('we');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleCategoryChange = (nextCat: CategoryFilter) => {
    const next = new URLSearchParams(searchParams);
    next.set('cat', nextCat);
    if (
      !hasExplicitTeam ||
      (selectedTeam !== 'all' &&
        nextCat !== 'all' &&
        teamsById.get(selectedTeam)?.category !== nextCat)
    ) {
      next.set('team', 'all');
    }
    next.delete('day');
    next.delete('we');
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    const next = new URLSearchParams();
    next.set('view', viewMode);
    if (enableYouth) next.set('cat', 'all');
    next.set('team', 'all');
    next.set('venue', 'all');
    next.set('status', 'all');
    if (isArchivedSeason) next.set('season', currentSeason.id);
    setSearchParams(next, { replace: true });
  };

  const allSortedTeams = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const visibleTeams = useMemo(() => {
    if (selectedCategory === 'senioren') {
      return allSortedTeams.filter((t) => t.category === 'senioren');
    }
    if (selectedCategory === 'jugend') {
      return allSortedTeams.filter((t) => t.category === 'jugend');
    }
    return allSortedTeams;
  }, [allSortedTeams, selectedCategory]);

  const selectedTeamMeta =
    selectedTeam === 'all' ? undefined : teamsById.get(selectedTeam);

  const scopedTies = useMemo(() => {
    if (selectedCategory === 'senioren') {
      return ties.filter((t) => t.category === 'senioren');
    }
    if (selectedCategory === 'jugend') {
      return ties.filter((t) => t.category === 'jugend');
    }
    return ties;
  }, [ties, selectedCategory]);

  const filteredTies = useMemo(() => {
    const filtered = scopedTies.filter((tie) => {
      if (selectedTeam !== 'all' && tie.teamId !== selectedTeam) return false;
      if (selectedVenue === 'home' && !tie.isHome) return false;
      if (selectedVenue === 'away' && tie.isHome) return false;
      if (
        selectedStatus === 'upcoming' &&
        tie.status !== 'scheduled' &&
        tie.status !== 'live' &&
        tie.status !== 'postponed'
      ) {
        return false;
      }
      if (selectedStatus === 'completed' && tie.status !== 'completed') {
        return false;
      }
      return true;
    });
    return sortScheduleTies(filtered, selectedStatus);
  }, [scopedTies, selectedTeam, selectedVenue, selectedStatus]);

  const weekendTies = useMemo(
    () =>
      selectedTeam === 'all'
        ? scopedTies
        : scopedTies.filter((t) => t.teamId === selectedTeam),
    [scopedTies, selectedTeam],
  );

  const shownTies = viewMode === 'wochenende' ? weekendTies : filteredTies;

  const listKey = [
    seasonId,
    selectedCategory,
    selectedTeam,
    selectedVenue,
    selectedStatus,
  ].join();

  const dayGroups = useMemo(
    () => groupTiesByDay(filteredTies, myTeamId),
    [filteredTies, myTeamId],
  );

  const weekends = useMemo(
    () => groupTiesByWeekend(weekendTies, venuesById),
    [weekendTies, venuesById],
  );

  const anchorDayIdx = useMemo(
    () =>
      findAnchorDayIndex(
        dayGroups,
        todayKey,
        wantedDayKey,
        selectedStatus,
        isArchivedSeason,
      ),
    [dayGroups, todayKey, wantedDayKey, selectedStatus, isArchivedSeason],
  );

  const activeWeekendIdx = useMemo(() => {
    if (weekends.length === 0) return 0;
    if (wantedWeekendKey) {
      const idx = weekends.findIndex((w) => w.key === wantedWeekendKey);
      if (idx >= 0) return idx;
    }
    if (isArchivedSeason) return weekends.length - 1;
    const nextIdx = weekends.findIndex((w) => w.endDateKey >= todayKey);
    return nextIdx >= 0 ? nextIdx : weekends.length - 1;
  }, [weekends, wantedWeekendKey, isArchivedSeason, todayKey]);

  const handleExportIcs = () => {
    const teamLabel =
      selectedTeam === 'all'
        ? '1. BV Mülheim'
        : teamsById.get(selectedTeam)?.name ?? selectedTeam;
    const calName = `BVM Liga — ${teamLabel} (${currentSeason.shortLabel})`;
    const ics = buildScheduleIcs({
      ties: shownTies,
      teamsById,
      venuesById,
      seasonId,
      calendarName: calName,
    });
    const fileSlug = selectedTeam === 'all' ? 'alle-teams' : selectedTeam;
    const filename = `bvm-liga-${seasonId}-${fileSlug}.ics`;
    downloadIcsFile(filename, ics);
    setIcsNotice(
      `Download gestartet: ${filename} (${countText(shownTies.length, 'Spiel', 'Spiele')})`,
    );
    window.setTimeout(() => setIcsNotice(null), 4000);
  };

  const visibleHalls = useMemo(() => {
    if (selectedCategory === 'all') return halls;
    const usedIds = new Set(scopedTies.map((t) => t.venueOverride?.id ?? t.venueId));
    return halls.filter((h) => h.isHomeHall || usedIds.has(h.id));
  }, [halls, selectedCategory, scopedTies]);

  const summary = useMemo(
    () =>
      buildFilterSummary({
        viewMode,
        selectedCategory,
        selectedTeamMeta,
        selectedVenue,
        selectedStatus,
        shownCount: shownTies.length,
        hallCount: visibleHalls.length,
      }),
    [
      viewMode,
      selectedCategory,
      selectedTeamMeta,
      selectedVenue,
      selectedStatus,
      shownTies.length,
      visibleHalls.length,
    ],
  );

  const getRailLink = useCallback(
    (param: 'day' | 'we', value: string) => {
      const next = new URLSearchParams(searchParams);
      next.set(param, value);
      return `/spielplan?${next.toString()}`;
    },
    [searchParams],
  );

  if (loading) return <LoadingState />;
  if (error) return <DataErrorCard message={error} onRetry={() => void reload()} />;

  const activeDayKey = dayGroups[anchorDayIdx]?.dateKey;
  const activeWeekend = weekends[activeWeekendIdx];

  const showSidebarLayout =
    viewMode === 'karten' || viewMode === 'liste' || viewMode === 'kalender';

  const renderEmpty = () => (
    <div className="court-section">
      <EmptyState
        title="Keine Spiele für diese Auswahl"
        action={
          <div className="flex flex-wrap gap-3">
            <Button onClick={resetFilters}>Alle Spiele zeigen</Button>
            {selectedTeamMeta?.externalUrl && (
              <ExternalButton
                href={selectedTeamMeta.externalUrl}
                icon={<IconExternal />}
              >
                Offizielle DBV-Seite
              </ExternalButton>
            )}
          </div>
        }
      >
        <p>
          {selectedTeamMeta?.externalUrl
            ? `Der Verband zeigt die Spiele der ${selectedTeamMeta.division} nur auf seiner Seite.`
            : 'Mit den gewählten Filtern gibt es in dieser Saison kein Spiel.'}
        </p>
      </EmptyState>
    </div>
  );

  return (
    <div className="sp-root">
      {viewMode === 'karten' && dayGroups.length > 1 && (
        <HangRail
          label="Spieltag wählen"
          items={dayGroups.map((day) => ({
            key: day.dateKey,
            label: `${day.date.long}, ${countText(day.ties.length, 'Spiel', 'Spiele')}${day.hasLive ? ', live' : ''}`,
            to: getRailLink('day', day.dateKey),
            current: day.dateKey === activeDayKey,
            card: (
              <LeafCard
                top={day.date.day}
                bottom={day.date.month}
                tone={day.hasLive ? 'live' : 'stock'}
                tab={day.hasMyTeam}
                rings
              />
            ),
          }))}
        />
      )}

      {viewMode === 'wochenende' && weekends.length > 1 && (
        <HangRail
          label="Wochenende wählen"
          items={weekends.map((we) => {
            const firstTie = we.ties[0];
            const firstDate = getDateParts(
              firstTie ? firstTie.scheduledAt : we.startDateKey,
            );
            const hasLive = we.ties.some((t) => isRunning(t, nowMs));
            const hasMyTeam =
              myTeamId !== null && we.ties.some((t) => t.teamId === myTeamId);
            return {
              key: we.key,
              label: `Wochenende ${we.label}, ${countText(we.ties.length, 'Spiel', 'Spiele')}`,
              to: getRailLink('we', we.key),
              current: we.key === activeWeekend?.key,
              card: (
                <LeafCard
                  top={firstDate.day}
                  bottom={firstDate.month}
                  tone={hasLive ? 'live' : 'stock'}
                  tab={hasMyTeam}
                  rings
                />
              ),
            };
          })}
        />
      )}

      <div className="court court--lined">
        <header className="sp-head">
          <div className="sp-head__top">
            <h1 className="t-h1">Spielplan</h1>
            <div className="sp-head__mobile-actions">
              {(enableYouth || viewMode !== 'hallen') && (
                <Button
                  kind={summary.activeCount > 0 ? 'card' : 'line'}
                  icon={<IconSort />}
                  aria-expanded={filterOpen}
                  onClick={() => setFilterOpen(true)}
                >
                  {summary.activeCount > 0
                    ? `Filter (${summary.activeCount})`
                    : 'Filter'}
                </Button>
              )}
              {viewMode !== 'hallen' && (
                <IconButton
                  label="Spielplan als Kalenderdatei (.ics) exportieren"
                  icon={<IconCalendarAdd />}
                  disabled={shownTies.length === 0}
                  onClick={handleExportIcs}
                />
              )}
            </div>
          </div>

          {summary.activeCount > 0 && (
            <div className="sp-head__summary" data-filtered="">
              <p className="sp-head__summary-text">{summary.text}</p>
              <button
                type="button"
                className="sp-clear-btn"
                onClick={resetFilters}
              >
                <IconClose />
                <span>Filter löschen</span>
              </button>
            </div>
          )}

          <div className="sp-head__tabs">
            <Tabs
              label="Spielplan-Ansicht"
              options={VIEW_TABS}
              value={viewMode}
              onChange={(next) => updateParam('view', next)}
              fit
            />
          </div>
        </header>

        {isDesktop && (
          <ScheduleFilters
            viewMode={viewMode}
            enableYouth={enableYouth}
            teams={visibleTeams}
            selectedCategory={selectedCategory}
            selectedTeam={selectedTeam}
            selectedVenue={selectedVenue}
            selectedStatus={selectedStatus}
            shownCount={shownTies.length}
            onCategoryChange={handleCategoryChange}
            onTeamChange={(val) => updateParam('team', val)}
            onVenueChange={(val) => updateParam('venue', val)}
            onStatusChange={(val) => updateParam('status', val)}
            onExportIcs={handleExportIcs}
          />
        )}

        {viewMode === 'wochenende' && (
          <WeekendScheduleView
            weekends={weekends}
            activeIndex={activeWeekendIdx}
            teamsById={teamsById}
            venuesById={venuesById}
            nowMs={nowMs}
            onSelectWeekend={(weKey) => updateParam('we', weKey)}
            onResetFilters={resetFilters}
          />
        )}

        {viewMode === 'hallen' && (
          <HallDirectoryView
            halls={visibleHalls}
            ties={scopedTies}
            teamsById={teamsById}
            isArchivedSeason={isArchivedSeason}
            nowMs={nowMs}
          />
        )}

        {showSidebarLayout && (
          <div className="court-split">
            <div>
              {viewMode === 'kalender' && (
                <CalendarScheduleView
                  ties={filteredTies}
                  teamsById={teamsById}
                  venuesById={venuesById}
                  seasonId={seasonId}
                  listKey={listKey}
                  nowMs={nowMs}
                  myTeamId={myTeamId}
                  onResetFilters={resetFilters}
                />
              )}

              {viewMode === 'karten' &&
                (filteredTies.length === 0 ? (
                  renderEmpty()
                ) : (
                  <ScheduleKartenList
                    ties={filteredTies}
                    listKey={listKey}
                    teamsById={teamsById}
                    venuesById={venuesById}
                    nowMs={nowMs}
                    todayKey={todayKey}
                    selectedStatus={selectedStatus}
                    isArchivedSeason={isArchivedSeason}
                    myTeamId={myTeamId}
                    wantedDayKey={wantedDayKey}
                  />
                ))}

              {viewMode === 'liste' &&
                (filteredTies.length === 0 ? (
                  renderEmpty()
                ) : (
                  <ScheduleListeRows
                    ties={filteredTies}
                    listKey={listKey}
                    teamsById={teamsById}
                    venuesById={venuesById}
                    nowMs={nowMs}
                    todayKey={todayKey}
                    selectedStatus={selectedStatus}
                    isArchivedSeason={isArchivedSeason}
                  />
                ))}
            </div>

            <div className="court-side">
              <ScheduleStandingsSidebar
                teams={visibleTeams}
                ties={scopedTies}
                standings={standings}
                standingsByTeamId={standingsByTeamId}
                selectedTeam={selectedTeam}
                onSelectTeam={(val) => updateParam('team', val)}
              />
            </div>
          </div>
        )}
      </div>

      {!isDesktop && (
        <ScheduleFilterDialog
          open={filterOpen}
          viewMode={viewMode}
          enableYouth={enableYouth}
          teams={visibleTeams}
          selectedCategory={selectedCategory}
          selectedTeam={selectedTeam}
          selectedVenue={selectedVenue}
          selectedStatus={selectedStatus}
          shownCount={shownTies.length}
          hasActiveFilters={summary.activeCount > 0}
          onCategoryChange={handleCategoryChange}
          onTeamChange={(val) => updateParam('team', val)}
          onVenueChange={(val) => updateParam('venue', val)}
          onStatusChange={(val) => updateParam('status', val)}
          onClose={() => setFilterOpen(false)}
          onReset={resetFilters}
        />
      )}

      {icsNotice && (
        <p role="status" className="sp-toast on-plate">
          {icsNotice}
        </p>
      )}
    </div>
  );
}
