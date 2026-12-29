import { Button } from '../../design/Button';
import { Chips, type ChoiceOption } from '../../design/Choice';
import { Dialog } from '../../design/Dialog';
import { IconCalendarAdd } from '../../design/icons';
import { countText } from '../../design/tieView';
import type { CategoryFilter, Team } from '../../types/domain';
import type { ScheduleViewMode } from './scheduleState';
import { TeamSelectorDropdown } from './TeamSelectorDropdown';

export type VenueFilter = 'all' | 'home' | 'away';
export type StatusFilter = 'all' | 'upcoming' | 'completed';

const CATEGORY_OPTIONS: readonly ChoiceOption<CategoryFilter>[] = [
  { value: 'all', label: 'Alle' },
  { value: 'senioren', label: 'Senioren' },
  { value: 'jugend', label: 'Jugend' },
];

const VENUE_OPTIONS: readonly ChoiceOption<VenueFilter>[] = [
  { value: 'all', label: 'Alle Orte' },
  { value: 'home', label: 'Heim' },
  { value: 'away', label: 'Auswärts' },
];

const STATUS_OPTIONS: readonly ChoiceOption<StatusFilter>[] = [
  { value: 'all', label: 'Alle' },
  { value: 'upcoming', label: 'Anstehend' },
  { value: 'completed', label: 'Beendet' },
];

export interface ScheduleFiltersProps {
  viewMode: ScheduleViewMode;
  enableYouth: boolean;
  teams: Team[];
  selectedCategory: CategoryFilter;
  selectedTeam: string;
  selectedVenue: VenueFilter;
  selectedStatus: StatusFilter;
  shownCount: number;
  onCategoryChange: (cat: CategoryFilter) => void;
  onTeamChange: (teamId: string) => void;
  onVenueChange: (venue: VenueFilter) => void;
  onStatusChange: (status: StatusFilter) => void;
  onExportIcs: () => void;
}

/** Inline filter row for desktop screens. On phones the filter dialog opens instead. */
export function ScheduleFilters({
  viewMode,
  enableYouth,
  teams,
  selectedCategory,
  selectedTeam,
  selectedVenue,
  selectedStatus,
  shownCount,
  onCategoryChange,
  onTeamChange,
  onVenueChange,
  onStatusChange,
  onExportIcs,
}: ScheduleFiltersProps) {
  const showVenueAndStatus =
    viewMode === 'karten' || viewMode === 'liste' || viewMode === 'kalender';
  const showTeam = viewMode !== 'hallen';

  if (!enableYouth && !showTeam) return null;

  return (
    <div className="sp-filters-bar" aria-label="Filter">
      {enableYouth && (
        <Chips
          label="Altersklasse"
          options={CATEGORY_OPTIONS}
          value={selectedCategory}
          onChange={onCategoryChange}
        />
      )}

      {showTeam && (
        <TeamSelectorDropdown
          teams={teams}
          selectedCategory={selectedCategory}
          selectedTeam={selectedTeam}
          hideLabel
          className="sp-filters-bar__team"
          onChange={onTeamChange}
        />
      )}

      {showVenueAndStatus && (
        <>
          <Chips
            label="Spielort"
            options={VENUE_OPTIONS}
            value={selectedVenue}
            onChange={onVenueChange}
          />
          <Chips
            label="Status"
            options={STATUS_OPTIONS}
            value={selectedStatus}
            onChange={onStatusChange}
          />
        </>
      )}

      {showTeam && (
        <div className="sp-filters-bar__ics">
          <Button
            kind="line"
            icon={<IconCalendarAdd />}
            disabled={shownCount === 0}
            onClick={onExportIcs}
          >
            In den Kalender
          </Button>
        </div>
      )}
    </div>
  );
}

interface ScheduleFilterDialogProps extends Omit<ScheduleFiltersProps, 'onExportIcs'> {
  open: boolean;
  hasActiveFilters: boolean;
  onClose: () => void;
  onReset: () => void;
}

/** Filter sheet on phones and tablets so filters never fill the first screen. */
export function ScheduleFilterDialog({
  open,
  viewMode,
  enableYouth,
  teams,
  selectedCategory,
  selectedTeam,
  selectedVenue,
  selectedStatus,
  shownCount,
  hasActiveFilters,
  onCategoryChange,
  onTeamChange,
  onVenueChange,
  onStatusChange,
  onClose,
  onReset,
}: ScheduleFilterDialogProps) {
  const showVenueAndStatus =
    viewMode === 'karten' || viewMode === 'liste' || viewMode === 'kalender';
  const showTeam = viewMode !== 'hallen';

  return (
    <Dialog open={open} onClose={onClose} title="Filter">
      <div className="sp-filter-dialog">
        {enableYouth && (
          <div className="sp-filter-dialog__group">
            <span className="sp-filter-dialog__label">Altersklasse</span>
            <Chips
              label="Altersklasse"
              options={CATEGORY_OPTIONS}
              value={selectedCategory}
              onChange={onCategoryChange}
              fit
            />
          </div>
        )}

        {showTeam && (
          <TeamSelectorDropdown
            teams={teams}
            selectedCategory={selectedCategory}
            selectedTeam={selectedTeam}
            onChange={onTeamChange}
          />
        )}

        {showVenueAndStatus && (
          <>
            <div className="sp-filter-dialog__group">
              <span className="sp-filter-dialog__label">Spielort</span>
              <Chips
                label="Spielort"
                options={VENUE_OPTIONS}
                value={selectedVenue}
                onChange={onVenueChange}
                fit
              />
            </div>

            <div className="sp-filter-dialog__group">
              <span className="sp-filter-dialog__label">Status</span>
              <Chips
                label="Status"
                options={STATUS_OPTIONS}
                value={selectedStatus}
                onChange={onStatusChange}
                fit
              />
            </div>
          </>
        )}

        <div className="sp-filter-dialog__actions">
          <Button onClick={onClose}>
            {viewMode === 'hallen'
              ? 'Anwenden'
              : `${countText(shownCount, 'Spiel', 'Spiele')} zeigen`}
          </Button>
          {hasActiveFilters && (
            <Button
              kind="line"
              onClick={() => {
                onReset();
                onClose();
              }}
            >
              Zurücksetzen
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
