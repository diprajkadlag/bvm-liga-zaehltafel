import { countText, getRecordText, type TieState, type TieView } from '../../design/tieView';

const byStart = (a: TieView, b: TieView) =>
  a.tie.scheduledAt.localeCompare(b.tie.scheduledAt);

const inState = (views: TieView[], ...states: TieState[]) =>
  views.filter((v) => states.includes(v.state)).sort(byStart);

/**
 * The match for the big board: my team, then a running match, then the next
 * match of the day, then the last result.
 */
export function pickLeadMatch(
  views: TieView[],
  myTeamId: string | null,
): TieView | undefined {
  return (
    views.find((v) => myTeamId !== null && v.tie.teamId === myTeamId) ??
    inState(views, 'live')[0] ??
    inState(views, 'soon')[0] ??
    inState(views, 'played').at(-1) ??
    views[0]
  );
}

export interface MatchGroup {
  title: string;
  views: TieView[];
}

/** The other matches of the day, in the order of interest */
export function groupMatches(views: TieView[]): MatchGroup[] {
  return [
    { title: 'Läuft gerade', views: inState(views, 'live') },
    { title: 'Kommt noch', views: inState(views, 'soon', 'postponed') },
    { title: 'Noch kein Ergebnis', views: inState(views, 'waiting', 'open') },
    { title: 'Beendet', views: inState(views, 'played') },
  ].filter((group) => group.views.length > 0);
}

/** One sentence under the date: what happened, what is still to come */
export function describeMatchday(views: TieView[]): string {
  const live = inState(views, 'live').length;
  const soon = inState(views, 'soon', 'postponed').length;
  const missing = inState(views, 'waiting', 'open').length;
  const played = inState(views, 'played');

  if (played.length === views.length) {
    const count = (result: TieView['result']) =>
      played.filter((v) => v.result === result).length;
    const record = getRecordText(
      count('Sieg'),
      count('Unentschieden'),
      count('Niederlage'),
    );
    return `${countText(views.length, 'Spiel', 'Spiele')}: ${record}.`;
  }

  // Only the first number carries the noun: "3 Spiele laufen, 1 kommt noch"
  const parts: string[] = [];
  const add = (count: number, one: string, many: string) => {
    if (count === 0) return;
    const noun = parts.length === 0 ? (count === 1 ? ' Spiel' : ' Spiele') : '';
    parts.push(`${count}${noun} ${count === 1 ? one : many}`);
  };
  add(live, 'läuft', 'laufen');
  add(soon, 'kommt noch', 'kommen noch');
  add(played.length, 'ist beendet', 'sind beendet');
  if (missing > 0) {
    parts.push(
      countText(missing, 'Ergebnis fehlt noch', 'Ergebnisse fehlen noch'),
    );
  }
  return `${parts.join(', ')}.`;
}
