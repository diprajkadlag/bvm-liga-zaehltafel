import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type Tie,
} from '../types/domain';

/**
 * Joins labels that share one text: a club sometimes writes one remark for
 * several disciplines, and this remark must not appear several times.
 */
export function groupByText(
  entries: Array<{ label: string; text: string }>,
): string[] {
  const labelsByText = new Map<string, string[]>();
  for (const { label, text } of entries) {
    labelsByText.set(text, [...(labelsByText.get(text) ?? []), label]);
  }
  return Array.from(
    labelsByText,
    ([text, labels]) => `${labels.join(', ')}: ${text}`,
  );
}

/** Walkover and remarks of one match in full words, for cards and lists. */
export function collectTieNotes(tie: Tie): string[] {
  const total = getDisciplineOrderForTie(tie).length;
  const notes: string[] = [];
  if (tie.tieWalkover === 'home_walkover_win') {
    notes.push(`Kampflos für ${tie.homeTeamName} (${total}:0)`);
  } else if (tie.tieWalkover === 'away_walkover_win') {
    notes.push(`Kampflos für ${tie.awayTeamName} (0:${total})`);
  }
  const remarks = tie.disciplines.flatMap((d) => {
    const text = d.note?.trim();
    return text ? [{ label: DISCIPLINE_META[d.code].shortLabel, text }] : [];
  });
  return [...notes, ...groupByText(remarks)];
}
