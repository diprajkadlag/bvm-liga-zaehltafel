import { findDuplicatePlayers } from '../../domain/scoring';
import {
  DISCIPLINE_META,
  type DisciplineCode,
  type DisciplineMatch,
} from '../../types/domain';
import type { LineupIssue, LineupValidationResult } from '../../utils/lineupRules';
import { MAX_GAMES, playersKey } from './namePool';
import type { Side } from './scoreWords';

export interface RuleNote {
  /** The note stands below this game */
  code: DisciplineCode;
  /** All games that it concerns: they get a warning sign */
  codes: DisciplineCode[];
  text: string;
  isError: boolean;
  /** The app can repair this: the word on the button */
  repair?: string;
}

const short = (code: DisciplineCode) => DISCIPLINE_META[code].shortLabel;

/** "1. HD und GD", "1. HD, 1. HE und GD" */
export function joinGames(codes: DisciplineCode[]): string {
  const names = codes.map(short);
  const last = names.pop() ?? '';
  return names.length > 0 ? `${names.join(', ')} und ${last}` : last;
}

/** The plain sentence for a rule, for a captain who does not know the rule book */
function explain(issue: LineupIssue): string {
  const who = issue.playerName ?? 'Diese Person';
  const games = joinGames(issue.disciplines);
  switch (issue.code) {
    case 'hd_order':
    case 'hd_equal_sum':
    case 'he_order':
    case 'empty_game_above':
    case 'too_few_games':
    case 'no_woman':
    case 'unlisted_player':
    case 'order_not_checked':
      return issue.message;
    case 'gender_mismatch':
      return issue.playerName
        ? `${who} darf im ${games} nicht spielen: Das Spiel ist nur für ${
            issue.disciplines.some((code) => DISCIPLINE_META[code].allowedGenders[0] === 'w')
              ? 'Damen'
              : 'Herren'
          }.`
        : 'Im Gemischten Doppel spielen ein Herr und eine Dame.';
    case 'max_matches_exceeded':
      return `${who} steht in ${issue.disciplines.length} Spielen (${games}). Erlaubt sind 2.`;
    case 'duplicate_in_pair':
      return `${who} steht im ${games} zweimal.`;
    case 'duplicate_discipline_group':
      return `${who} steht im ${games}. Erlaubt ist nur eins davon.`;
    case 'inactive_player':
      return issue.message;
    case 'higher_team_player':
      return `${who} ist für eine höhere Mannschaft gemeldet und darf hier nicht spielen.`;
    case 'lower_team_substitute':
      return `${who} ist Ersatz aus einer tieferen Mannschaft.`;
  }
}

/** The notes for the board, each one below the last game that it concerns */
export function getRuleNotes(
  validation: LineupValidationResult | null,
  order: readonly DisciplineCode[],
): RuleNote[] {
  if (!validation) return [];
  const notes: RuleNote[] = [];
  const known = new Set<string>();
  for (const issue of validation.issues) {
    // The plate of a player already shows the lower team
    if (issue.code === 'lower_team_substitute') continue;
    const text = explain(issue);
    // Three singles in a wrong order give up to three equal messages
    if (known.has(text)) {
      const note = notes.find((n) => n.text === text);
      note?.codes.push(...issue.disciplines);
      continue;
    }
    known.add(text);
    notes.push({
      code: issue.disciplines[0] ?? order[0]!,
      codes: [...issue.disciplines],
      text,
      isError: issue.severity === 'error',
      repair:
        issue.code === 'hd_order'
          ? 'Paare tauschen'
          : issue.code === 'he_order'
            ? 'Nach Rang ordnen'
            : undefined,
    });
  }
  return notes.map((note) => ({
    ...note,
    code: note.codes.reduce(
      (last, code) => (order.indexOf(code) > order.indexOf(last) ? code : last),
      note.code,
    ),
  }));
}

/**
 * Supplemental checks for names not found in the roster (custom names, Mini teams,
 * or opponent names): duplicate in the same pair, or more than 2 games across the tie.
 */
export function getCustomNameNotes(
  matches: DisciplineMatch[],
  side: Side,
  existingNotes: RuleNote[],
  order: readonly DisciplineCode[],
  checkMaxGames: boolean,
): RuleNote[] {
  const key = playersKey(side);
  const existingTexts = new Set(existingNotes.map((n) => n.text));
  const extra: RuleNote[] = [];

  for (const match of matches) {
    for (const dup of findDuplicatePlayers(match[key])) {
      const text = `${dup} steht im ${short(match.code)} zweimal.`;
      if (!existingTexts.has(text)) {
        existingTexts.add(text);
        extra.push({ code: match.code, codes: [match.code], text, isError: true });
      }
    }
  }

  if (checkMaxGames) {
    const byNorm = new Map<string, { name: string; codes: DisciplineCode[] }>();
    for (const match of matches) {
      for (const raw of match[key]) {
        const name = raw.trim();
        if (!name) continue;
        const norm = name.toLocaleLowerCase('de-DE');
        const entry = byNorm.get(norm);
        if (!entry) byNorm.set(norm, { name, codes: [match.code] });
        else if (!entry.codes.includes(match.code)) entry.codes.push(match.code);
      }
    }
    for (const { name, codes } of byNorm.values()) {
      if (codes.length <= MAX_GAMES) continue;
      const text = `${name} steht in ${codes.length} Spielen (${joinGames(codes)}). Erlaubt sind ${MAX_GAMES}.`;
      if (!existingTexts.has(text)) {
        existingTexts.add(text);
        const lastCode = codes.reduce(
          (last, c) => (order.indexOf(c) > order.indexOf(last) ? c : last),
          codes[0]!,
        );
        extra.push({ code: lastCode, codes, text, isError: true });
      }
    }
  }

  return extra;
}
