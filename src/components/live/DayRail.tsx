import { HangRail } from '../../design/HangRail';
import { LeafCard } from '../../design/NumberCard';
import { countText, getDateParts } from '../../design/tieView';
import type { LiveDateEntry } from '../../domain/liveDateStrip';

/** All days with matches, and today. Each day is a card on the rail. */
export function DayRail({
  days,
  currentKey,
  myTeamName,
  getLink,
}: {
  days: LiveDateEntry[];
  currentKey: string;
  myTeamName: string | undefined;
  getLink: (dateKey: string) => string;
}) {
  return (
    <HangRail
      label="Spieltag wählen"
      items={days.map((day) => {
        const date = getDateParts(day.dateKey);
        const label = [
          day.isToday ? `Heute, ${date.long}` : date.long,
          day.tieCount === 0 ? 'kein Spiel' : countText(day.tieCount, 'Spiel', 'Spiele'),
          day.hasLive ? 'live' : '',
          day.hasMyTeam && myTeamName ? `mit ${myTeamName}` : '',
        ]
          .filter(Boolean)
          .join(', ');
        return {
          key: day.dateKey,
          label,
          to: getLink(day.dateKey),
          current: day.dateKey === currentKey,
          card: (
            <LeafCard
              top={date.day}
              bottom={day.isToday ? 'Heute' : date.month}
              tone={day.hasLive ? 'live' : 'stock'}
              tab={day.hasMyTeam}
              rings
            />
          ),
        };
      })}
    />
  );
}
