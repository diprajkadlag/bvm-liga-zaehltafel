import { useMemo, useState, type ReactNode } from 'react';
import { Chips } from '../../design/Choice';
import { IconChevronDown } from '../../design/icons';
import { SlotBoard } from '../../design/SlotBoard';
import { EmptyState } from '../../design/States';
import { countText } from '../../design/tieView';
import { useMediaQuery } from '../../design/useMediaQuery';
import { formatPlayerName } from '../../domain/privacy';
import type { PlayerNameMode, Team, Tie } from '../../types/domain';
import {
  computePlayerStats,
  type PlayerStatCategory,
  type PlayerStatRow,
  type PlayerStatSort,
} from '../../utils/playerStats';

const CATEGORIES: readonly { value: PlayerStatCategory; label: string }[] = [
  { value: 'overall', label: 'Gesamt' },
  { value: 'singles', label: 'Einzel' },
  { value: 'doubles', label: 'Doppel' },
  { value: 'mixed', label: 'Mixed' },
];

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

/** "Quote": wins in percent, without a digit after the comma */
const percent = (row: PlayerStatRow) => `${Math.round(row.winRate)} %`;

function SortHead({
  sort,
  current,
  onSort,
  title,
  children,
}: {
  sort: PlayerStatSort;
  current: PlayerStatSort;
  onSort: (sort: PlayerStatSort) => void;
  title: string;
  children: ReactNode;
}) {
  const active = sort === current;
  return (
    <th scope="col" aria-sort={active ? 'descending' : undefined}>
      <button
        type="button"
        title={title}
        aria-pressed={active}
        className="slot-board__sort"
        data-active={active || undefined}
        onClick={() => onSort(sort)}
      >
        {children}
        {active && <IconChevronDown />}
      </button>
    </th>
  );
}

/** Wins and losses of each player. A tap on a column sorts the list. */
export function PlayerStatsBoard({
  ties,
  teamId,
  teamsById,
  playerNameMode,
}: {
  ties: Tie[];
  teamId: string;
  teamsById: Map<string, Team>;
  playerNameMode: PlayerNameMode;
}) {
  const [category, setCategory] = useState<PlayerStatCategory>('overall');
  const [sortBy, setSortBy] = useState<PlayerStatSort>('winRate');
  const isWide = useMediaQuery('(min-width: 768px)');

  const isClub = teamId === 'all';
  const rows = useMemo(
    () => computePlayerStats(ties, { teamId, category, sortBy }),
    [ties, teamId, category, sortBy],
  );

  return (
    <div className="grid gap-3">
      <Chips
        label="Disziplin"
        options={CATEGORIES}
        value={category}
        onChange={setCategory}
        className="w-fit max-w-full"
      />
      {rows.length === 0 ? (
        <div className="-mx-(--page)">
          <EmptyState title="Noch keine Bilanz">
            <p>Eine Bilanz entsteht aus jedem beendeten Spiel mit Namen.</p>
          </EmptyState>
        </div>
      ) : (
        <SlotBoard caption="Bilanzen der Spielerinnen und Spieler" wide>
          <thead>
            <tr>
              <th scope="col" className="slot-board__place">
                <span className="visually-hidden">Nummer</span>
              </th>
              <th scope="col" className="slot-board__name">
                Name
              </th>
              <SortHead sort="played" current={sortBy} onSort={setSortBy} title="Nach Spielen sortieren">
                Spiele
              </SortHead>
              <SortHead sort="wins" current={sortBy} onSort={setSortBy} title="Nach Siegen sortieren">
                S:N
              </SortHead>
              {isWide && (
                <>
                  <th scope="col">Sätze</th>
                  <th scope="col">Bälle</th>
                </>
              )}
              <SortHead sort="winRate" current={sortBy} onSort={setSortBy} title="Nach Quote sortieren">
                Quote
              </SortHead>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              // The list of the whole club is long: a phone shows the team only
              const details = [
                isClub &&
                  row.teams.map((id) => teamsById.get(id)?.shortName ?? id).join(', '),
                !isClub &&
                  !isWide &&
                  `Sätze\u00a0${signed(row.setDiff)}, Bälle\u00a0${signed(row.pointDiff)}`,
                row.walkoverCount > 0 && `${row.walkoverCount}\u00a0kampflos`,
              ].filter(Boolean);
              return (
                <tr key={row.playerName}>
                  <td className="slot-board__place">{i + 1}</td>
                  <th scope="row" className="slot-board__name">
                    <span className="block">
                      {formatPlayerName(row.playerName, playerNameMode)}
                    </span>
                    {details.length > 0 && (
                      <span className="slot-board__details">{details.join(', ')}</span>
                    )}
                  </th>
                  <td>{row.played}</td>
                  <td>
                    {row.wins}:{row.losses}
                  </td>
                  {isWide && (
                    <>
                      <td className="slot-board__quiet">{signed(row.setDiff)}</td>
                      <td className="slot-board__quiet">{signed(row.pointDiff)}</td>
                    </>
                  )}
                  <td className="slot-board__main">{percent(row)}</td>
                </tr>
              );
            })}
          </tbody>
        </SlotBoard>
      )}
      <p className="t-small t-quiet">
        {rows.length > 0 && `${countText(rows.length, 'Name', 'Namen')}. `}
        S:N heißt Siege zu Niederlagen.
        {(isWide || !isClub) &&
          ' Sätze und Bälle zeigen den Unterschied zwischen gewonnenen und verlorenen.'}
      </p>
    </div>
  );
}
