import { useState } from 'react';
import { buildPublicLiveMatchUrl } from '../domain/guestLineup';
import { buildGoogleMapsUrl } from '../domain/timezone';
import type { Venue } from '../types/domain';
import { buildSingleTieIcs, downloadIcsFile } from '../utils/icsExport';
import { shareOrCopyLink } from '../utils/shareLink';
import { Button, ExternalButton, LinkButton } from './Button';
import { IconCalendarAdd, IconPin, IconShare } from './icons';
import { getCountdownText, getHallName, type TieView } from './tieView';

interface MatchFactsProps {
  view: TieView;
  venue: Venue | undefined;
  nowMs: number;
  seasonId: string;
  /** Address of the match page, with the season parameter */
  to: string;
  /** `false` on a page for one day: the date is already in the heading. */
  showDate?: boolean;
}

/** When the match begins or began, in words */
function getTimeText(
  view: TieView,
  nowMs: number,
  showDate: boolean,
): { main: string; sub: string } {
  // The space before "Uhr" never breaks
  const clock = `${view.when.time}\u00a0Uhr`;
  const start = `${view.when.long}, ${clock}`;
  const began = `Beginn war um ${clock}`;
  switch (view.state) {
    case 'soon': {
      const countdown = getCountdownText(view.tie.scheduledAt, nowMs);
      return showDate
        ? { main: countdown.charAt(0).toUpperCase() + countdown.slice(1), sub: start }
        : { main: `Beginn ${countdown}`, sub: '' };
    }
    // The tag of the board already says "Live" or "Noch kein Ergebnis"
    case 'live':
    case 'waiting':
      return { main: began, sub: '' };
    case 'open':
      return { main: 'Das Ergebnis fehlt noch', sub: start };
    case 'postponed':
      return { main: 'Das Spiel ist verlegt', sub: `Geplant war ${start}` };
    case 'cancelled':
      return { main: 'Das Spiel ist abgesagt', sub: `Geplant war ${start}` };
    case 'played':
      return showDate ? { main: view.when.long, sub: clock } : { main: began, sub: '' };
  }
}

/**
 * The facts beside the big board: when, where, and what a reader can do now.
 * Before a match the way to the hall comes first, afterwards the match report.
 */
export function MatchFacts({
  view,
  venue,
  nowMs,
  seasonId,
  to,
  showDate = true,
}: MatchFactsProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const { tie, state } = view;
  const hall = tie.venueOverride ?? venue;
  const time = getTimeText(view, nowMs, showDate);
  const isAhead = state === 'soon' || state === 'postponed';

  const saveToCalendar = () => {
    downloadIcsFile(
      `bvm-liga-${tie.id}.ics`,
      buildSingleTieIcs({ tie, team: view.team, venue: hall, seasonId }),
    );
  };

  const shareLink = async () => {
    const result = await shareOrCopyLink(
      `${tie.homeTeamName} vs. ${tie.awayTeamName} — Live-Spielstand`,
      buildPublicLiveMatchUrl(tie.id, seasonId),
    );
    if (result !== 'copied') return;
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 2500);
  };

  return (
    <>
      <div>
        <p className="t-h3">{time.main}</p>
        {time.sub && <p className="t-quiet">{time.sub}</p>}
      </div>
      <div>
        {hall ? (
          <>
            <p className="font-semibold">{getHallName(hall)}</p>
            <p className="t-small t-quiet">
              <span className="inline-block">{hall.street},</span>{' '}
              <span className="inline-block">
                {hall.postalCode} {hall.city}
              </span>
            </p>
          </>
        ) : (
          <p className="t-quiet">Die Halle steht noch nicht fest.</p>
        )}
      </div>
      <div className="match-board__actions">
        {!isAhead && (
          <LinkButton to={to}>
            {state === 'played' ? 'Spielbericht' : 'Spiel öffnen'}
          </LinkButton>
        )}
        {state === 'live' && (
          <Button kind="line" icon={<IconShare />} onClick={() => void shareLink()}>
            {linkCopied ? 'Link kopiert' : 'Link teilen'}
          </Button>
        )}
        {hall && state !== 'played' && state !== 'cancelled' && (
          <ExternalButton
            href={buildGoogleMapsUrl(hall)}
            kind={isAhead ? 'card' : 'line'}
            icon={<IconPin />}
          >
            Route
          </ExternalButton>
        )}
        {isAhead && (
          <>
            <Button kind="line" icon={<IconCalendarAdd />} onClick={saveToCalendar}>
              Kalender
            </Button>
            <LinkButton kind="line" to={to}>
              Zum Spiel
            </LinkButton>
          </>
        )}
      </div>
    </>
  );
}
