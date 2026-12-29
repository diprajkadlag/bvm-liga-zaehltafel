import { Fragment, useMemo, useState } from 'react';
import { ExternalButton } from '../../design/Button';
import { IconExternal } from '../../design/icons';
import { SlotBoard, SlotColumnSelect, SlotZone } from '../../design/SlotBoard';
import { EmptyState } from '../../design/States';
import { useMediaQuery } from '../../design/useMediaQuery';
import type { StandingsRow, Team, TeamStandings } from '../../types/domain';
import { TeamClubCrest } from '../brand/TeamClubCrest';

type ColumnId = 'points' | 'record' | 'games' | 'sets' | 'rallies';

const COLUMNS: readonly {
  value: ColumnId;
  label: string;
  title: string;
  read: (row: StandingsRow) => string;
}[] = [
  {
    value: 'points',
    label: 'Punkte',
    title: 'Tabellenpunkte',
    read: (r) => `${r.leaguePointsFor}:${r.leaguePointsAgainst}`,
  },
  {
    value: 'record',
    label: 'S-U-N',
    title: 'Siege, Unentschieden, Niederlagen',
    read: (r) => `${r.wins}-${r.draws}-${r.losses}`,
  },
  {
    value: 'games',
    label: 'Spiele',
    title: 'Gewonnene und verlorene Spiele',
    read: (r) => `${r.matchesFor}:${r.matchesAgainst}`,
  },
  {
    value: 'sets',
    label: 'Sätze',
    title: 'Gewonnene und verlorene Sätze',
    read: (r) => `${r.setsFor}:${r.setsAgainst}`,
  },
  {
    value: 'rallies',
    label: 'Bälle',
    title: 'Gewonnene und verlorene Bälle',
    read: (r) => `${r.pointsFor}:${r.pointsAgainst}`,
  },
];

const ZONE_WORDS = { promotion: 'Aufstieg', relegation: 'Abstieg', none: '' } as const;

/**
 * The table of a league as a slot board. In a narrow place it shows one column
 * of numbers, and the head of this column chooses which one.
 */
export function StandingsBoard({
  standings,
  team,
  compact = false,
}: {
  standings: TeamStandings | undefined;
  team: Team;
  /** For the overview: only matches and points, without a choice */
  compact?: boolean;
}) {
  const [chosen, setChosen] = useState<ColumnId>('points');
  const isWide = useMediaQuery('(min-width: 768px)');
  const rows = useMemo(
    () => standings?.rows ?? [],
    [standings?.rows],
  );
  const link = standings?.sourceUrl || team.externalUrl;

  if (rows.length === 0) {
    return (
      <EmptyState
        title="Für diese Liga gibt es hier keine Tabelle"
        action={
          link && (
            <ExternalButton href={link} icon={<IconExternal />}>
              Offizielle DBV-Seite
            </ExternalButton>
          )
        }
      >
        <p>Der Verband zeigt die Tabelle der {team.division} nur auf seiner Seite.</p>
      </EmptyState>
    );
  }

  const columns = compact
    ? COLUMNS.filter((c) => c.value === 'points')
    : isWide
      ? COLUMNS
      : COLUMNS.filter((c) => c.value === chosen);
  const columnCount = columns.length + 3;

  return (
    <div className="grid gap-3">
      <SlotBoard
        caption={`Tabelle ${standings?.division ?? team.division}`}
        wide={!compact}
      >
        <thead>
          <tr>
            <th scope="col" className="slot-board__place">
              <span className="visually-hidden">Platz</span>
            </th>
            <th scope="col" className="slot-board__name">
              Mannschaft
            </th>
            <th scope="col">
              <abbr title="Ausgetragene Begegnungen" className="no-underline">
                Sp.
              </abbr>
            </th>
            {compact || isWide ? (
              columns.map((column) => (
                <th scope="col" key={column.value}>
                  <abbr title={column.title} className="no-underline">
                    {column.label}
                  </abbr>
                </th>
              ))
            ) : (
              <SlotColumnSelect
                label="Zahlen in dieser Spalte"
                options={COLUMNS}
                value={chosen}
                onChange={setChosen}
              />
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const zone = row.zone;
            const before = i === 0 ? 'none' : (rows[i - 1]?.zone ?? 'none');
            return (
              <Fragment key={row.teamName}>
                {zone !== before && (
                  <SlotZone columns={columnCount}>{ZONE_WORDS[zone]}</SlotZone>
                )}
                <tr data-bvm={row.isBvm || undefined}>
                  <td className="slot-board__place">{row.rank}</td>
                  <th scope="row" className="slot-board__name" lang="de">
                    <span className="flex items-center gap-2.5">
                      <TeamClubCrest teamName={row.teamName} size="xs" />
                      <span className="min-w-0">{row.teamName}</span>
                    </span>
                  </th>
                  <td className="slot-board__quiet">{row.played}</td>
                  {columns.map((column) => (
                    <td
                      key={column.value}
                      className={
                        column.value === 'points' || columns.length === 1
                          ? 'slot-board__main'
                          : undefined
                      }
                    >
                      {column.read(row)}
                    </td>
                  ))}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </SlotBoard>
      {!compact && link && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <p className="t-small t-quiet">
            Saison {standings?.season}
            {standings?.staffelCode ? `, Staffel ${standings.staffelCode}` : ''}
          </p>
          <ExternalButton href={link} icon={<IconExternal />}>
            Tabelle beim DBV
          </ExternalButton>
        </div>
      )}
    </div>
  );
}
