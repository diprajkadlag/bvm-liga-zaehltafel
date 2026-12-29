import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ExternalButton } from '../../design/Button';
import { Field } from '../../design/Field';
import { IconCheck, IconCopy, IconPin } from '../../design/icons';
import { SectionHead } from '../../design/SectionHead';
import { EmptyState } from '../../design/States';
import { StatusTag } from '../../design/StatusTag';
import { countText, getDateParts, getHallName } from '../../design/tieView';
import { summarizeTie } from '../../domain/aggregation';
import { isAwaitingResult, isCurrentOrAhead } from '../../domain/tieStatus';
import { buildGoogleMapsUrl } from '../../domain/timezone';
import type { Hall, Team, Tie } from '../../types/domain';
import { copyText } from '../../utils/shareLink';

interface HallDirectoryViewProps {
  halls: Hall[];
  ties: Tie[];
  teamsById: Map<string, Team>;
  isArchivedSeason: boolean;
  nowMs: number;
}

const INITIAL_HALL_MATCHES = 3;

/** List of all halls with address, route, copy and the next matches in each hall. */
export function HallDirectoryView({
  halls,
  ties,
  teamsById,
  isArchivedSeason,
  nowMs,
}: HallDirectoryViewProps) {
  const { withSeasonParam } = useLeagueData();
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedHallIds, setExpandedHallIds] = useState<Set<string>>(
    () => new Set(),
  );

  const sortedHalls = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...halls]
      .filter((h) => {
        if (!q) return true;
        const haystack = [
          h.name,
          getHallName(h),
          h.clubAffiliation ?? '',
          h.street,
          h.postalCode,
          h.city,
          h.notes ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.isHomeHall) !== Boolean(b.isHomeHall)) {
          return a.isHomeHall ? -1 : 1;
        }
        const cityCmp = a.city.localeCompare(b.city, 'de');
        if (cityCmp !== 0) return cityCmp;
        return a.name.localeCompare(b.name, 'de');
      });
  }, [halls, query]);

  const tiesByHallId = useMemo(() => {
    const map = new Map<string, Tie[]>();
    const relevant = [...ties]
      .filter((t) =>
        isArchivedSeason ? t.status !== 'cancelled' : isCurrentOrAhead(t, nowMs),
      )
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    for (const tie of relevant) {
      const id = tie.venueOverride?.id ?? tie.venueId;
      const list = map.get(id);
      if (list) list.push(tie);
      else map.set(id, [tie]);
    }
    return map;
  }, [ties, isArchivedSeason, nowMs]);

  const { activeHalls, otherHalls } = useMemo(() => {
    const active: Hall[] = [];
    const other: Hall[] = [];
    for (const hall of sortedHalls) {
      if ((tiesByHallId.get(hall.id)?.length ?? 0) > 0) active.push(hall);
      else other.push(hall);
    }
    return { activeHalls: active, otherHalls: other };
  }, [sortedHalls, tiesByHallId]);

  const handleCopyAddress = async (hall: Hall) => {
    const text = [
      getHallName(hall),
      hall.street,
      `${hall.postalCode} ${hall.city}`.trim(),
    ]
      .filter(Boolean)
      .join(', ');
    if (!(await copyText(text, 'Adresse kopieren:'))) return;
    setCopiedId(hall.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === hall.id ? null : prev));
    }, 2200);
  };

  const toggleExpanded = (hallId: string) => {
    setExpandedHallIds((prev) => {
      const next = new Set(prev);
      if (next.has(hallId)) next.delete(hallId);
      else next.add(hallId);
      return next;
    });
  };

  const renderHallCard = (hall: Hall) => {
    const hallTies = tiesByHallId.get(hall.id) ?? [];
    const isCopied = copiedId === hall.id;
    const isExpanded = expandedHallIds.has(hall.id);
    const shownHallTies = isExpanded
      ? hallTies
      : hallTies.slice(0, INITIAL_HALL_MATCHES);
    const details = [
      hall.clubAffiliation,
      hall.courtCount !== undefined ? `${hall.courtCount} Felder` : '',
    ]
      .filter(Boolean)
      .join(', ');

    return (
      <article key={hall.id} className="sp-hall">
        <div className="sp-hall__head">
          <h3 className="t-h3">{getHallName(hall)}</h3>
          <div className="sp-hall__tags">
            {hall.isHomeHall && <StatusTag kind="win">Heimhalle</StatusTag>}
            {hallTies.length > 0 && (
              <span className="t-small t-quiet t-num">
                {countText(hallTies.length, 'Spiel', 'Spiele')}
              </span>
            )}
          </div>
        </div>

        <div>
          <p>
            {hall.street ? `${hall.street}, ` : ''}
            {hall.postalCode} {hall.city}
          </p>
          {details && <p className="t-small t-quiet">{details}</p>}
          {hall.notes && <p className="t-small t-quiet mt-1">{hall.notes}</p>}
        </div>

        <div className="sp-hall__actions">
          <ExternalButton
            href={buildGoogleMapsUrl(hall)}
            kind="card"
            icon={<IconPin />}
          >
            Route
          </ExternalButton>
          <Button
            kind="line"
            icon={isCopied ? <IconCheck /> : <IconCopy />}
            onClick={() => void handleCopyAddress(hall)}
          >
            {isCopied ? 'Kopiert' : 'Adresse kopieren'}
          </Button>
        </div>

        {hallTies.length > 0 && (
          <div>
            <p className="t-small t-quiet font-semibold">
              {isArchivedSeason
                ? 'Spiele in dieser Saison'
                : 'Nächste Spiele in dieser Halle'}
            </p>
            <ul className="sp-hall__matches">
              {shownHallTies.map((tie) => {
                const team = teamsById.get(tie.teamId);
                const when = getDateParts(tie.scheduledAt);
                const summary = summarizeTie(tie);
                const hasScore =
                  tie.status === 'live' ||
                  summary.decidedDisciplines > 0 ||
                  summary.bvmOutcome !== 'pending';
                const isNoResult =
                  !hasScore &&
                  (tie.status === 'completed' || isAwaitingResult(tie, nowMs));
                const rightText = hasScore
                  ? `${when.short}, ${summary.homeMatches}:${summary.awayMatches}`
                  : isNoResult
                    ? `${when.short}, – : –`
                    : tie.status === 'postponed'
                      ? `${when.short}, Verlegt`
                      : tie.status === 'cancelled'
                        ? `${when.short}, Abgesagt`
                        : `${when.short}, ${when.time} Uhr`;
                return (
                  <li key={tie.id}>
                    <Link
                      to={withSeasonParam(`/match/${tie.id}`)}
                      className="sp-hall__match-link"
                    >
                      <span className="sp-team-wrap min-w-0" lang="de">
                        <strong>{team?.shortName ?? tie.teamId}</strong> gegen{' '}
                        {tie.opponentName}
                      </span>
                      <span className="sp-hall__match-date t-num shrink-0">
                        {rightText}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {hallTies.length > INITIAL_HALL_MATCHES && (
              <button
                type="button"
                className="sp-action mt-1"
                onClick={() => toggleExpanded(hall.id)}
              >
                {isExpanded
                  ? 'Weniger Spiele zeigen'
                  : `Alle ${countText(hallTies.length, 'Spiel', 'Spiele')} zeigen`}
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div>
      <div className="sp-halls-search">
        <Field
          label="Halle, Verein oder Ort suchen"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="z. B. Mülheim, Ludwig-Wolker, Essen"
        />
      </div>

      {sortedHalls.length === 0 ? (
        <div className="court-section">
          <EmptyState
            title="Keine Halle gefunden"
            action={<Button onClick={() => setQuery('')}>Suche löschen</Button>}
          >
            <p>Für „{query}“ gibt es keine passende Halle.</p>
          </EmptyState>
        </div>
      ) : (
        <>
          {activeHalls.length > 0 && (
            <section className="court-section" aria-labelledby="sp-active-halls">
              <SectionHead
                id="sp-active-halls"
                title={isArchivedSeason ? 'Hier wurde gespielt' : 'Hier wird gespielt'}
                action={
                  <span className="t-quiet t-num">
                    {countText(activeHalls.length, 'Halle', 'Hallen')}
                  </span>
                }
              />
              <div className="sp-halls-grid">{activeHalls.map(renderHallCard)}</div>
            </section>
          )}

          {otherHalls.length > 0 && (
            <section className="court-section" aria-labelledby="sp-other-halls">
              <SectionHead
                id="sp-other-halls"
                title="Weitere Hallen"
                action={
                  <span className="t-quiet t-num">
                    {countText(otherHalls.length, 'Halle', 'Hallen')}
                  </span>
                }
              />
              <div className="sp-halls-grid">
                {otherHalls.map(renderHallCard)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
