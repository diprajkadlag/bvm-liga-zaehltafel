#!/usr/bin/env node
/**
 * Modular schedule, roster, venue & scorecard sync script for BVM Liga.
 *
 * Supported sources: `turnierDeConfig.sourceType` in seasons.json, or by hand with
 * `--source=` or env `SYNC_SOURCE_TYPE`:
 * - `dbv-turnier` : Full official sync from dbv.turnier.de (all teams of the club, rosters,
 *                   venues, schedules & complete scorecards with GDPR cookie handshake)
 * - `json`        : JSON feed matching partial fixture objects
 * - `csv`         : Published Google Sheet CSV
 * - `turnier`     : Legacy opt-in simple HTML parser (fail-soft)
 *
 * Non-destructive merge guarantee:
 * - Updates schedule times, venues, team names, and officialHeadlineScore.
 * - NEVER overwrites ties marked `lockedByCaptain: true`.
 * - In `json`/`csv`/`turnier` modes, NEVER overwrites captain-entered discipline data.
 * - Keeps the stored data when a page of dbv.turnier.de fails or is not complete, and when
 *   a team, more than a few matches or more than a few results are missing.
 * - Writes nothing when a table of dbv.turnier.de has new columns.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../public/data');
const SEASONS_PATH = path.join(DATA_DIR, 'seasons.json');

/**
 * Reads `public/data/seasons.json` and returns the single season marked
 * `status: "active"`. Throws if missing or ambiguous so archived folders are
 * never touched accidentally.
 */
export function loadActiveSeason(seasonsPath = SEASONS_PATH) {
  if (!fs.existsSync(seasonsPath)) {
    throw new Error(`seasons.json nicht gefunden unter ${seasonsPath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(seasonsPath, 'utf8'));
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('seasons.json muss ein nicht-leeres Array sein.');
  }
  const active = parsed.filter((s) => s && s.status === 'active');
  if (active.length !== 1) {
    throw new Error(
      `Genau eine aktive Saison erwartet (status: "active"), gefunden: ${active.length}.`,
    );
  }
  const season = active[0];
  if (!season.id || !/^[a-zA-Z0-9-]+$/.test(season.id)) {
    throw new Error(`Ungültige aktive Saison-ID: "${season.id}"`);
  }
  return {
    season,
    dataDir: path.join(path.dirname(seasonsPath), season.id),
  };
}

export function loadSeasonById(seasonId, seasonsPath = SEASONS_PATH) {
  if (!fs.existsSync(seasonsPath)) {
    throw new Error(`seasons.json nicht gefunden unter ${seasonsPath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(seasonsPath, 'utf8'));
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('seasons.json muss ein nicht-leeres Array sein.');
  }
  const season = parsed.find((s) => s && s.id === seasonId);
  if (!season) {
    throw new Error(`Saison "${seasonId}" wurde in seasons.json nicht gefunden.`);
  }
  if (!season.id || !/^[a-zA-Z0-9-]+$/.test(season.id)) {
    throw new Error(`Ungültige Saison-ID: "${season.id}"`);
  }
  return {
    season,
    dataDir: path.join(path.dirname(seasonsPath), season.id),
  };
}

/**
 * Pre-write validation guard: ensures fetched payloads are non-empty and match
 * core schema expectations before any JSON file is overwritten.
 */
export function validateSyncPayload({
  venues,
  teams,
  ties,
  standings,
  rosters,
  halls,
}) {
  const errors = [];
  if (!Array.isArray(ties) || ties.length === 0) {
    errors.push('Keine Begegnungen (ties) im Sync-Payload vorhanden.');
  } else {
    const validStatuses = new Set([
      'scheduled',
      'live',
      'completed',
      'postponed',
      'cancelled',
    ]);
    for (const t of ties) {
      if (!t || typeof t.id !== 'string' || !t.id.trim()) {
        errors.push('Begegnung ohne gültige ID erkannt.');
        break;
      }
      if (!t.scheduledAt || Number.isNaN(new Date(t.scheduledAt).getTime())) {
        errors.push(`Begegnung ${t.id} hat kein gültiges Datum (${t.scheduledAt}).`);
        break;
      }
      if (!t.homeTeamName || !t.awayTeamName) {
        errors.push(`Begegnung ${t.id} hat fehlende Teamnamen.`);
        break;
      }
      if (!validStatuses.has(t.status)) {
        errors.push(`Begegnung ${t.id} hat ungültigen Status (${t.status}).`);
        break;
      }
    }
  }

  if (venues !== undefined) {
    if (!Array.isArray(venues) || venues.length === 0) {
      errors.push('Keine Hallen (venues) im Sync-Payload vorhanden.');
    } else if (venues.some((v) => !v?.id || !v?.name || !v?.city)) {
      errors.push('Mindestens eine Halle hat fehlende Pflichtfelder (id/name/city).');
    }
  }

  if (teams !== undefined) {
    if (!Array.isArray(teams) || teams.length === 0) {
      errors.push('Keine Mannschaften (teams) im Sync-Payload vorhanden.');
    } else if (teams.some((tm) => !tm?.id || !tm?.name || !tm?.division)) {
      errors.push('Mindestens eine Mannschaft hat fehlende Pflichtfelder (id/name/division).');
    }
  }

  if (standings !== undefined) {
    if (!Array.isArray(standings)) {
      errors.push('standings muss ein Array sein.');
    } else if (
      standings.some(
        (st) => !st?.teamId || !st?.division || !Array.isArray(st?.rows),
      )
    ) {
      errors.push('Mindestens eine Tabelle hat fehlende Pflichtfelder (teamId/division/rows).');
    }
  }

  if (rosters !== undefined) {
    if (!Array.isArray(rosters)) {
      errors.push('rosters muss ein Array sein.');
    } else if (
      rosters.some(
        (ro) => !ro?.teamId || !Array.isArray(ro?.men) || !Array.isArray(ro?.women),
      )
    ) {
      errors.push('Mindestens eine Meldeliste hat fehlende Pflichtfelder (teamId/men/women).');
    }
  }

  if (halls !== undefined) {
    if (!Array.isArray(halls) || halls.length === 0) {
      errors.push('halls muss ein nicht-leeres Array sein.');
    } else if (halls.some((h) => !h?.id || !h?.name || !h?.city)) {
      errors.push('Mindestens ein Halleneintrag hat fehlende Pflichtfelder (id/name/city).');
    }
  }

  return { valid: errors.length === 0, errors };
}

/** In a run on GitHub, "::warning::" shows the text on the page of the run. */
function warn(text) {
  console.warn(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}[sync:dbv] ${text}`);
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

const DISCIPLINE_ORDER = ['1HD', '2HD', 'DD', '1HE', '2HE', '3HE', 'DE', 'GD'];
const MINI_DISCIPLINE_ORDER = ['1D', '2D', '1E', '2E', '3E', '4E'];

const DBV_CODE_MAP = {
  HD1: '1HD',
  '1HD': '1HD',
  '1.HD': '1HD',
  HD2: '2HD',
  '2HD': '2HD',
  '2.HD': '2HD',
  DD: 'DD',
  HE1: '1HE',
  '1HE': '1HE',
  '1.HE': '1HE',
  HE2: '2HE',
  '2HE': '2HE',
  '2.HE': '2HE',
  HE3: '3HE',
  '3HE': '3HE',
  '3.HE': '3HE',
  DE: 'DE',
  GD: 'GD',
  MX: 'GD',
  DOPPEL1: '1D',
  '1D': '1D',
  '1.D': '1D',
  D1: '1D',
  DOPPEL2: '2D',
  '2D': '2D',
  '2.D': '2D',
  D2: '2D',
  EINZEL1: '1E',
  '1E': '1E',
  '1.E': '1E',
  E1: '1E',
  EINZEL2: '2E',
  '2E': '2E',
  '2.E': '2E',
  E2: '2E',
  EINZEL3: '3E',
  '3E': '3E',
  '3.E': '3E',
  E3: '3E',
  EINZEL4: '4E',
  '4E': '4E',
  '4.E': '4E',
  E4: '4E',
};

function getDisciplineOrder(scoringFormat = 'nrw-8-21') {
  return scoringFormat === 'nrw-6-21' ? MINI_DISCIPLINE_ORDER : DISCIPLINE_ORDER;
}

function createEmptyDisciplines(scoringFormat = 'nrw-8-21') {
  const order = getDisciplineOrder(scoringFormat);
  return order.map((code) => ({
    code,
    homePlayers: code.includes('E') ? [''] : ['', ''],
    awayPlayers: code.includes('E') ? [''] : ['', ''],
    sets: [],
    outcome: 'pending',
  }));
}

/** Venue ID of a match whose hall is not known yet. No hall has it, so the app shows "Spielort offen". */
const OPEN_VENUE_ID = 'offen';

function hasCaptainDisciplineData(tie) {
  if (!Array.isArray(tie?.disciplines)) return false;
  return tie.disciplines.some(
    (d) =>
      (Array.isArray(d.sets) && d.sets.length > 0) ||
      (d.outcome && d.outcome !== 'pending') ||
      (Array.isArray(d.homePlayers) &&
        d.homePlayers.some((p) => p && p.trim().length > 0)) ||
      (Array.isArray(d.awayPlayers) &&
        d.awayPlayers.some((p) => p && p.trim().length > 0)),
  );
}

const hasResult = (tie) =>
  tie?.status === 'completed' ||
  Boolean(tie?.tieWalkover) ||
  Boolean(tie?.officialHeadlineScore) ||
  hasCaptainDisciplineData(tie);

/**
 * The official total stands next to the scorecard only while the two differ. The app
 * then shows the total, because single results are missing or were changed later.
 */
function totalBesideCard(total, disciplines) {
  const card = summarizeParsedDisciplines(disciplines);
  const isInCard =
    card.decided > 0 && card.home === total?.home && card.away === total?.away;
  return total && !isInCard ? { home: total.home, away: total.away } : null;
}

/**
 * Pure non-destructive merge helper (exported for unit tests).
 */
export function mergeSyncedTies(existingTies, incomingFixtures, seasonLabel) {
  const byId = new Map(existingTies.map((t) => [t.id, structuredClone(t)]));
  let addedCount = 0;
  let updatedCount = 0;
  let skippedLockedCount = 0;

  for (const incoming of incomingFixtures) {
    if (!incoming || typeof incoming.id !== 'string' || !incoming.id.trim()) {
      continue;
    }

    const existing = byId.get(incoming.id);
    // A new match appears in the app as soon as it has a date
    if (!existing && !incoming.scheduledAt) continue;
    if (!existing) {
      const isHome = Boolean(incoming.isHome);
      const teamLabel = incoming.teamName || incoming.teamId || '1. BV Mülheim';
      const opponent = incoming.opponentName || 'Gegner';
      const disciplines =
        Array.isArray(incoming.disciplines) && incoming.disciplines.length > 0
          ? incoming.disciplines
          : createEmptyDisciplines();
      const headline = totalBesideCard(incoming.officialHeadlineScore, disciplines);
      const newTie = {
        id: incoming.id,
        season: incoming.season || seasonLabel,
        teamId: incoming.teamId || 'bvm-7',
        category: incoming.category || 'senioren',
        matchday: Number(incoming.matchday) || 1,
        scheduledAt: incoming.scheduledAt,
        isHome,
        homeTeamName: incoming.homeTeamName || (isHome ? teamLabel : opponent),
        awayTeamName: incoming.awayTeamName || (isHome ? opponent : teamLabel),
        opponentName: opponent,
        venueId: incoming.venueId || (isHome ? 'westenergie' : OPEN_VENUE_ID),
        status: incoming.officialHeadlineScore
          ? 'completed'
          : incoming.status || 'scheduled',
        tieWalkover: incoming.tieWalkover ?? null,
        disciplines,
        ...(headline ? { officialHeadlineScore: headline } : {}),
        revision: 1,
        updatedAt: incoming.updatedAt || new Date().toISOString(),
        syncSource: 'github-sync',
      };
      byId.set(newTie.id, newTie);
      addedCount++;
      continue;
    }

    // Strict protection for captain-locked ties
    if (existing.lockedByCaptain) {
      skippedLockedCount++;
      continue;
    }

    const changesSides =
      incoming.isHome !== undefined && incoming.isHome !== existing.isHome;
    const hasNewScorecard = hasCaptainDisciplineData(incoming);
    // The stored players stand on the old sides. Wait until the new scorecard can be read.
    if (
      changesSides &&
      !hasNewScorecard &&
      !incoming.isResultEmpty &&
      incoming.status !== 'cancelled' &&
      hasCaptainDisciplineData(existing)
    ) {
      continue;
    }

    let changed = false;
    const next = { ...existing };

    for (const field of [
      'scheduledAt',
      'venueId',
      'isHome',
      'opponentName',
      'homeTeamName',
      'awayTeamName',
      'matchday',
      'status',
    ]) {
      if (
        incoming[field] !== undefined &&
        incoming[field] !== null &&
        incoming[field] !== existing[field]
      ) {
        // Only an empty result cell opens a finished match again, see below
        if (
          field === 'status' &&
          existing.status === 'completed' &&
          (incoming.status === 'scheduled' || incoming.status === 'postponed')
        ) {
          continue;
        }
        next[field] = incoming[field];
        changed = true;
      }
    }

    // The stored hall belongs to the side that was at home before
    if (changesSides && !incoming.venueId) next.venueId = OPEN_VENUE_ID;

    // An explicit `null` withdraws an earlier walkover (e.g. the match was played after all)
    if (
      incoming.tieWalkover !== undefined &&
      (incoming.tieWalkover ?? null) !== (existing.tieWalkover ?? null)
    ) {
      next.tieWalkover = incoming.tieWalkover ?? null;
      changed = true;
    }

    if (incoming.isResultEmpty && hasResult(existing)) {
      // turnier.de took the result back, for example before a replay
      next.status = incoming.status;
      next.tieWalkover = null;
      next.disciplines = incoming.disciplines;
      delete next.officialHeadlineScore;
      changed = true;
    } else if (hasNewScorecard || incoming.officialHeadlineScore) {
      // Without a new scorecard the stored one stays
      if (
        hasNewScorecard &&
        JSON.stringify(existing.disciplines) !==
          JSON.stringify(incoming.disciplines)
      ) {
        next.disciplines = incoming.disciplines;
        changed = true;
      }
      const total = incoming.officialHeadlineScore;
      const headline = totalBesideCard(total, next.disciplines ?? []);
      if (
        JSON.stringify(existing.officialHeadlineScore ?? null) !==
        JSON.stringify(headline)
      ) {
        if (headline) next.officialHeadlineScore = headline;
        else delete next.officialHeadlineScore;
        changed = true;
      }
      if (total && existing.status === 'scheduled') {
        next.status = 'completed';
        changed = true;
      }
    }

    if (changed) {
      next.revision = (existing.revision || 0) + 1;
      next.updatedAt = new Date().toISOString();
      next.syncSource = 'github-sync';
      byId.set(next.id, next);
      updatedCount++;
    }
  }

  const ties = Array.from(byId.values()).sort(
    (a, b) =>
      new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
  );

  return { ties, addedCount, updatedCount, skippedLockedCount };
}

/**
 * How many matches or results can be gone in one run. An opponent who leaves the
 * group takes two matches away. More at once is a fault of the page.
 */
const MAX_PLAUSIBLE_LOSS = 2;

/**
 * Compares the new match lists with the stored matches of the given teams. `keep`
 * has the IDs of the matches that stay as they are stored, because the official
 * list cannot be right. `warnings` names each match or result that is gone.
 */
export function findImplausibleLosses(stored, incoming, teamIds) {
  const keep = new Set();
  const warnings = [];
  const idsOf = (ties) => ties.map((t) => t.id).join(', ');

  const storedById = new Map(stored.map((t) => [t.id, t]));
  const emptied = incoming.filter(
    (t) => t.isResultEmpty && hasResult(storedById.get(t.id)),
  );
  if (emptied.length > MAX_PLAUSIBLE_LOSS) {
    emptied.forEach((t) => keep.add(t.id));
    warnings.push(
      `${emptied.length} Ergebnisse fehlen auf einmal. Die gespeicherten bleiben: ${idsOf(emptied)}`,
    );
  } else if (emptied.length > 0) {
    warnings.push(`Ergebnis auf turnier.de gelöscht: ${idsOf(emptied)}`);
  }

  const incomingIds = new Set(incoming.map((t) => t.id));
  for (const teamId of teamIds) {
    const before = stored.filter((t) => t.teamId === teamId);
    const now = incoming.filter((t) => t.teamId === teamId);
    const missing = before.filter((t) => !incomingIds.has(t.id));
    if (missing.length === 0) continue;

    // After a new draw all matches have new numbers, and the list is not shorter
    const isNewDraw = now.length >= before.length;
    const isWithdrawal =
      now.length > 0 &&
      missing.length <= MAX_PLAUSIBLE_LOSS &&
      !missing.some(hasResult);
    if (isNewDraw || isWithdrawal) {
      warnings.push(`Auf turnier.de gelöscht: ${idsOf(missing)}`);
    } else {
      missing.forEach((t) => keep.add(t.id));
      warnings.push(
        `${missing.length} Begegnungen fehlen in der Liste. Die gespeicherten bleiben: ${idsOf(missing)}`,
      );
    }
  }
  return { keep, warnings };
}

/**
 * Parses the "Ergebnis" cell of the official match list. dbv.turnier.de uses:
 * - `5-3`        : regular result
 * - `{7-1}`      : result changed afterwards by the Staffelbetreuer (Umwertung)
 * - `[8-0 o.K.]` : awarded without play ("ohne Kampf"); "o.K." stands next to the losing side
 *
 * Returns null for an empty cell, an unknown format or more than `maxMatches` matches.
 */
export function parseOfficialScoreCell(rawText, maxMatches = 8) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  const m = text.match(
    /^[[{(]?\s*(?:o\.\s*K\.\s*)?([0-8])\s*[-:]\s*([0-8])(?:\s*o\.\s*K\.)?\s*[\]})]?$/i,
  );
  if (!m || Number(m[1]) + Number(m[2]) > maxMatches) return null;
  return {
    home: Number(m[1]),
    away: Number(m[2]),
    withoutPlay: /o\.\s*K\./i.test(text),
  };
}

/**
 * Comments for all current matches. When a page was not readable this time
 * (`isUnread`), the comments of the last run stay.
 */
export function mergeMatchComments(previous, incoming, ties, isUnread) {
  const merged = {};
  for (const tie of ties) {
    const list = incoming[tie.id] ?? (isUnread(tie) ? previous[tie.id] : null);
    if (list?.length) merged[tie.id] = list;
  }
  return merged;
}

/**
 * Never lets an empty or missing table or roster replace existing data. A failed or
 * incomplete page of dbv.turnier.de must not erase what the app already shows.
 */
export function keepPreviousWhenEmpty(previous, incoming, isEmpty) {
  const idOf = (entry) => entry.teamId ?? entry.id;
  const prevByTeam = new Map((previous || []).map((p) => [idOf(p), p]));
  const incomingIds = new Set(incoming.map(idOf));
  return [
    ...incoming.map((entry) => {
      const prev = prevByTeam.get(idOf(entry));
      return prev && isEmpty(entry) && !isEmpty(prev) ? prev : entry;
    }),
    ...(previous || []).filter((p) => !incomingIds.has(idOf(p))),
  ];
}

/**
 * A table that cannot be the one of our team loses its rows, so that the stored table
 * stays: our own team is missing, or more than two teams are gone at once.
 */
function emptyWrongTables(stored, incoming) {
  const rowsBefore = new Map(stored.map((s) => [s.teamId, s.rows.length]));
  return incoming.map((table) => {
    const before = rowsBefore.get(table.teamId) ?? 0;
    const now = table.rows.length;
    const isWrong =
      now > 0 &&
      before > 0 &&
      (now < before - MAX_PLAUSIBLE_LOSS || !table.rows.some((r) => r.isBvm));
    if (!isWrong) return table;
    warn(
      `Tabelle ${table.teamId}: ${now} statt ${before} Mannschaften oder ohne 1. BV Mülheim. Die gespeicherte bleibt.`,
    );
    return { ...table, rows: [] };
  });
}

function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * Computes ISO 8601 string with exact `Europe/Berlin` offset (+01:00 or +02:00).
 */
function parseGermanDateTimeToIso(raw) {
  const m = String(raw || '').match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min] = m;
  const naiveUtc = new Date(`${yyyy}-${mm}-${dd}T${hh}:${min}:00Z`);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin',
    timeZoneName: 'shortOffset',
  }).formatToParts(naiveUtc);
  const offsetRaw =
    parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+1';
  const offMatch = offsetRaw.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const sign = offMatch ? offMatch[1] : '+';
  const offH = offMatch ? offMatch[2].padStart(2, '0') : '01';
  const offM = offMatch && offMatch[3] ? offMatch[3].padStart(2, '0') : '00';
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:00${sign}${offH}:${offM}`;
}

const cleanText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/** name@web.de, also with umlauts, and name (at) web.de */
const EMAIL =
  /[\p{L}\d][\p{L}\d._%+-]*(?:@(?:[\p{L}\d-]+\.)+\p{L}{2,}| ?[([{] ?(?:at|@) ?[)\]}] ?[\p{L}\d](?:[\p{L}\d.-]*[\p{L}\d])?)/giu;
/** Starts with +, 0208, 0049 or 49. The digits can have spaces, dots, slashes and dashes between them. */
const PHONE = /(?<!\d|\d[-–])(?:\+|0\d\d|49)(?:[ ./()\u2010-\u2015\u2212-]{0,3}\d)+/g;
/** Number of a player in the association, for example 07-012345. */
const PLAYER_ID = /(?<!\d)\d{2}[-–]\d{5,}(?!\d)/g;

/**
 * Contact data and player IDs stay on the official site. This app must not publish
 * them a second time. Scores such as "0-21 0-21" and dates are no phone numbers.
 */
export function withoutContactData(text) {
  return text
    .replace(EMAIL, '[E-Mail siehe turnier.de]')
    .replace(PHONE, (found) => {
      const digits = found.replace(/\D/g, '').length;
      const isPhone = digits >= (found.startsWith('49') ? 11 : 9);
      return isPhone ? '[Telefon siehe turnier.de]' : found;
    })
    .replace(PLAYER_ID, '[Spieler-ID siehe turnier.de]');
}

/** The app accepts no longer note (`MAX_NOTE_LENGTH` in src/domain/schemas.ts). */
const MAX_NOTE_LENGTH = 300;

function toNote(text) {
  const note = withoutContactData(text);
  return note.length > MAX_NOTE_LENGTH
    ? `${note.slice(0, MAX_NOTE_LENGTH - 1)}…`
    : note;
}

const findCommentTable = ($) =>
  $('table').filter(
    (_, element) =>
      cleanText($(element).children('caption').text()) === 'Kommentar',
  );

/**
 * Comments of clubs and officials below a match on dbv.turnier.de, the newest
 * first. `$` is the loaded match page.
 */
export function parseMatchComments($) {
  return findCommentTable($)
    .find('> tbody > tr')
    .map((_, tr) => {
      const cells = $(tr).children('td');
      const message = cells.eq(1);
      message.find('br').replaceWith('\n');
      const text = withoutContactData(
        message
          .text()
          .replace(/\r/g, '')
          .replace(/[^\S\n]+/g, ' ')
          .replace(/ ?\n ?/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim(),
      );
      const author = withoutContactData(
        cleanText(cells.eq(2).text()).replace(/\s*\(A\)$/, ''),
      );
      const postedAt = parseGermanDateTimeToIso(cleanText(cells.eq(3).text()));
      return text && postedAt ? { text, author, postedAt } : null;
    })
    .get();
}

/**
 * Retirements and no-shows in words, as the clubs copied them from the paper
 * report to the head of the match page.
 */
export function parseIncidentNote($) {
  const read = (label) => {
    const row = $('th')
      .filter((_, th) => cleanText($(th).text()).startsWith(label))
      .first();
    const text = cleanText(row.next('td').text());
    return text === '-' ? '' : text;
  };
  return toNote(
    read('Spielaufgabe') || read("weitere 'Besondere Vorkommnisse'"),
  );
}

/**
 * Parses dbv.turnier.de venue string like:
 *   "46119 Oberhausen-Osterfeld, TH Friesenhügel, Kapellenstr. 84"
 * into structured Venue fields.
 */
function parseVenueString(raw) {
  const cleaned = withoutContactData(cleanText(raw));
  if (!cleaned) return null;

  const segments = cleaned.split(',').map((s) => s.trim()).filter(Boolean);
  const first = segments[0] || '';
  const zipCity = first.match(/^(\d{5})\s+(.+)$/);

  const postalCode = zipCity ? zipCity[1] : '';
  const city = zipCity ? zipCity[2].replace(/\//g, ' / ') : cleaned;
  const name = segments[1] || `Sporthalle ${city}`;
  const street = segments.slice(2).join(', ') || '';

  // Keep familiar stable IDs for Mülheim's primary halls
  let id = slugify(`${postalCode}-${name}-${street}`);
  if (/Westenergie Sporthalle/i.test(name)) id = 'westenergie';
  else if (/Ludwig-Wolker/i.test(cleaned)) id = 'ludwig-wolker';
  else if (/Otto-Pankok|von Bock Str|Von-Bock-Str/i.test(cleaned)) id = 'von-bock';

  return {
    id,
    name,
    street,
    postalCode,
    city: city.replace(/\s*\/\s*Ruhr$/i, ' an der Ruhr'),
  };
}

/** "5-31", "J2-6" or "3-13-D14": number 13 of the club, in doubles number 14. */
const RANK_CODE = /^([JSM]\d+|\d+)\s*-\s*(\d+)(?:\s*-\s*D\s*(\d+))?$/i;
/** Numbers of youth teams start with a letter: "J2-6", "S1-10", "M3-41". */
const isYouthCode = (code) => /^[JSM]\d/i.test(String(code || ''));
/** Youth teams stand in the order J1, J2, S1, M1, M2. */
const youthPlace = (code) => 'JSM'.indexOf(code[0]) * 100 + Number(code.slice(1));

/**
 * Rows of the current round. A line such as "Rückrunde" starts the list again
 * with new numbers, so only the last list is valid.
 */
function readCurrentRound($, table) {
  let rows = [];
  let isNewRound = false;
  $(table)
    .find('tbody tr')
    .each((_, tr) => {
      const cells = $(tr)
        .children('td')
        .map((__, td) => $(td).text().replace(/\s+/g, ' ').trim())
        .get();
      if (cells.length < 5) {
        isNewRound = true;
        return;
      }
      if (isNewRound) rows = [];
      isNewRound = false;
      rows.push(cells);
    });
  return rows;
}

function splitPlayerName(rawName) {
  if (rawName.includes(',')) {
    const [last, ...first] = rawName.split(',').map((s) => s.trim());
    return [first.join(' ').trim(), last];
  }
  const parts = rawName.split(/\s+/).filter(Boolean);
  return [parts[0] || rawName, parts.slice(1).join(' ') || rawName];
}

/**
 * Player page of a team (teamrankingplayers.aspx). It has two parts: the players
 * of the team and "Spieler aus anderen Mannschaften", who are registered for
 * another team and played for this one. `$` is the page, read with cheerio.
 *
 * Player id and year of birth stay out of the result on purpose: everything in
 * public/data is readable by everyone.
 */
export function parsePlayerLists($, meta, clubTeams = []) {
  const own = { men: [], women: [] };
  const other = { men: [], women: [] };
  /** Official player id -> entry, to show each person once. */
  const ownIds = new Set();
  const otherById = new Map();
  let isOwnPart = true;

  $('h2, h3, h4, table.ruler').each((_, el) => {
    if ((el.tagName || '').toLowerCase() !== 'table') {
      if (/Spieler aus anderen Mannschaften/i.test($(el).text())) isOwnPart = false;
      return;
    }
    const isWomen = /frau|dame/i.test($(el).find('caption').text());
    const list = (isOwnPart ? own : other)[isWomen ? 'women' : 'men'];

    for (const cells of readCurrentRound($, el)) {
      const [firstName, lastName] = splitPlayerName(
        cells[2] || cells.find((c) => c.includes(',')) || '',
      );
      if (!firstName || !lastName) continue;

      const localRank = list.length + 1;
      const [, prefix, rank, doubles] = (cells[0] || '').match(RANK_CODE) ?? [];
      const code = prefix?.toUpperCase() ?? String(meta.badgeCode || meta.teamNum);
      const vrlRank = rank ? Number(rank) : localRank;
      const owner = clubTeams.find((t) => String(t.badgeCode) === code) ?? meta;
      const idStart = isOwnPart ? meta.id : `${meta.id}-aus-${code}`;
      const entry = {
        id: `${idStart}-${isWomen ? 'w' : 'm'}-${vrlRank}-${localRank}`,
        teamNumber: isYouthCode(code) ? owner.teamNum : Number(code),
        vrlRank,
        ...(doubles ? { doublesRank: Number(doubles) } : {}),
        rangCode: `${code}-${vrlRank}${doubles ? `-D${Number(doubles)}` : ''}`,
        teamLocalRank: localRank,
        rank: localRank,
        gender: isWomen ? 'F' : 'M',
        name: `${firstName} ${lastName}`,
        firstName,
        lastName,
        aktiv: !(cells[6] || 'ja').toLowerCase().startsWith('n'),
        bemerkungen: withoutContactData(cells[7] || ''),
      };

      const playerId = cells[4] || entry.name;
      if (isOwnPart) {
        ownIds.add(playerId);
        list.push(entry);
        continue;
      }
      if (ownIds.has(playerId)) continue;
      const known = otherById.get(playerId);
      if (!known) {
        otherById.set(playerId, entry);
        list.push(entry);
        continue;
      }
      // A youth player can also have a number in a senior team, e.g. M1-13 and
      // 7-63. The number of the same category as this team stays.
      const isYouthTeam = isYouthCode(meta.badgeCode);
      if (
        isYouthCode(known.rangCode) !== isYouthTeam &&
        isYouthCode(code) === isYouthTeam
      ) {
        const { teamLocalRank, rank: place } = known;
        Object.assign(known, entry, { teamLocalRank, rank: place });
      }
    }
  });

  const hasOther = other.men.length + other.women.length > 0;
  return { ...own, ...(hasOther ? { fromOtherTeams: other } : {}) };
}

/**
 * Group code and number for the header of the match report (Spielbericht), e.g.
 * "O19-N1 – O19-N1-KL – (065) Kreisliga Nord 1" -> O19-N1-KL and 065.
 */
export function parseGroup(raw) {
  const text = String(raw || '');
  const codes = text.match(/\b[OU]\d{2}-[A-Z0-9]+-[A-Z0-9]+\b/gi) ?? [];
  const groupCode = codes.at(-1);
  const groupNumber = text.match(/\((\w+)\)/)?.[1];
  return {
    ...(groupCode ? { groupCode } : {}),
    ...(groupNumber ? { groupNumber } : {}),
  };
}

function parseDivisionLabel(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  // e.g. "O19-N1 – O19-N1-KL – (065) Kreisliga Nord 1" or "U19-N1 – U17-N1-BL – (M07) U17 Bezirksliga Nord 1"
  const parts = cleaned.split(/\s*[–—-]\s*/).map((p) => p.trim()).filter(Boolean);
  const lastWithGroup = cleaned.match(/\((\w+)\)\s*(.+)$/);
  if (lastWithGroup) {
    const codePart =
      parts.find((p) => /^(?:O19|U\d+)-/i.test(p) && p.split('-').length >= 3) ||
      parts[1] ||
      '';
    return {
      division: lastWithGroup[2].trim(),
      staffelCode: codePart ? `${codePart} (${lastWithGroup[1]})` : lastWithGroup[1],
    };
  }
  if (/O19-GW-B1/i.test(cleaned)) {
    return { division: '1. Bundesliga', staffelCode: 'O19-GW-B1' };
  }
  if (/O19-GW-B2/i.test(cleaned)) {
    return { division: '2. Bundesliga Nord', staffelCode: 'O19-GW-B2' };
  }
  return { division: cleaned || 'BLV-NRW', staffelCode: parts[1] || undefined };
}

function splitCsvLine(line) {
  return line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
}

function parseCsvFixtures(csvText) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]);
  const fixtures = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = cells[idx] ?? '';
    });
    if (!row.id) continue;

    const fixture = {
      id: row.id,
      season: row.season,
      teamId: row.teamId || 'bvm-7',
      category: row.category || 'senioren',
      matchday: Number(row.matchday) || 1,
      scheduledAt: row.scheduledAt,
      isHome: row.isHome === 'true' || row.isHome === '1' || row.isHome === 'Heim',
      opponentName: row.opponentName,
      venueId: row.venueId || 'westenergie',
    };

    if (row.homeScore !== '' && row.awayScore !== '') {
      const home = Number(row.homeScore);
      const away = Number(row.awayScore);
      if (
        Number.isInteger(home) &&
        Number.isInteger(away) &&
        home >= 0 &&
        away >= 0 &&
        home <= 8 &&
        away <= 8
      ) {
        fixture.officialHeadlineScore = { home, away };
      }
    }

    fixtures.push(fixture);
  }
  return fixtures;
}

/** The time limit counts until the complete page is here, not only its first byte. */
async function fetchWithTimeout(url, options = {}, timeoutMs = 15_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const { ok, status, headers } = res;
    return { ok, status, headers, body: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const RETRY_WAITS_MS = [2_000, 10_000];

/** The next run comes hours later, so a page that fails gets two more tries. */
async function withRetry(task) {
  for (const wait of RETRY_WAITS_MS) {
    try {
      return await task();
    } catch {
      await sleep(wait);
    }
  }
  return task();
}

/**
 * Headings of the official tables, up to the last column that the sync reads.
 * `null` stands for the name of a team, and "Punkte*3" for a heading over 3 columns.
 */
const TABLE_HEADINGS = {
  teams: ['Mannschaft', 'Disziplin', 'Spielort'],
  players: ['lfd. Nr.', '', 'Spieler', '', 'Spieler-ID', 'GJahr', 'Aktiv', 'Bemerkungen'],
  matches: ['', 'Spieltermin', 'Staffel', 'Spieltag', 'Runde', 'Nr', 'Heim', '-', 'Gast', 'Ergebnis', '', 'Spielort'],
  scorecard: ['Disziplin', null, '-', null, 'Ergebnis'],
  comments: ['', 'Nachricht', 'Benutzer', 'Zeitpunkt Eintrag'],
  standings: ['', '', 'gespielt', 'Punkte*3', 'GEW', 'REM', 'VER', 'Spiele*3', 'Sätze*3', 'Spielpunkte*3'],
};

/** turnier.de has a new form. All values would land in the wrong fields, so the run stops. */
class NewTableFormError extends Error {}

function checkHeadings($, table, expected) {
  const found = $(table)
    .find('> thead > tr')
    .last()
    .children('th, td')
    .map((_, cell) => {
      const columns = Number($(cell).attr('colspan')) || 1;
      return cleanText($(cell).text()) + (columns > 1 ? `*${columns}` : '');
    })
    .get();
  if (expected.some((text, i) => text !== null && text !== found[i])) {
    throw new NewTableFormError(
      `Eine Tabelle auf turnier.de hat neue Spalten (${found.join('|')}). Bitte scripts/sync-schedule.mjs anpassen.`,
    );
  }
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx], idx);
      await sleep(120);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return results;
}

function isValidFinishedSet(home, away) {
  const hi = Math.max(home, away);
  const lo = Math.min(home, away);
  return (
    (hi === 21 && lo <= 19) ||
    (hi >= 22 && hi <= 29 && hi - lo === 2) ||
    (hi === 30 && (lo === 28 || lo === 29))
  );
}

/** Also a set that a retirement stopped, for example 11-5 or 22-21. */
function isPossibleSet({ home, away }) {
  const hi = Math.max(home, away);
  return (
    hi <= 21 ||
    isValidFinishedSet(home, away) ||
    (hi < 30 && Math.abs(home - away) < 2)
  );
}

function countSetsWon(sets) {
  let home = 0;
  let away = 0;
  for (const s of sets) {
    if (!isValidFinishedSet(s.home, s.away)) continue;
    if (s.home > s.away) home++;
    else away++;
  }
  return { home, away };
}

/** 2:0 or 2:1. Each set has a winner, and the last one decides. */
function isFinalResult(sets) {
  const wins = countSetsWon(sets);
  const last = sets.at(-1);
  return (
    (sets.length === 2 || sets.length === 3) &&
    wins.home + wins.away === sets.length &&
    (last.home > last.away ? wins.home : wins.away) === 2
  );
}

/**
 * Reads the result of one discipline. An entry that cannot be right, for example
 * the set 25-20, becomes a note and no result. The app refuses such a set.
 */
export function parseDisciplineScoreCell(rawCell, homePlayers, awayPlayers) {
  const text = cleanText(rawCell);
  const sets = Array.from(text.matchAll(/(\d{1,2})\s*-\s*(\d{1,2})/g), (m) => ({
    home: Number(m[1]),
    away: Number(m[2]),
  }));
  const unclear = {
    sets: [],
    outcome: 'pending',
    note: `Unklares Ergebnis auf turnier.de: ${text}`,
  };

  const lower = text.toLowerCase();
  const homeEmpty = homePlayers.every((p) => !p.trim());
  const awayEmpty = awayPlayers.every((p) => !p.trim());

  let outcome = 'pending';
  let note;

  const rerated = lower.match(/umwertung gegen (gast|heim|beide)/);
  if (rerated) {
    // The official statistics count a re-rated discipline as 21:0 21:0 for the other side
    outcome =
      rerated[1] === 'gast'
        ? 'home_walkover_win'
        : rerated[1] === 'heim'
          ? 'away_walkover_win'
          : 'double_walkover';
    const played = sets.map((s) => `${s.home}:${s.away}`).join(', ');
    note = `Umwertung gegen ${rerated[1] === 'gast' ? 'Gast' : rerated[1] === 'heim' ? 'Heim' : 'beide'}${played ? ` (gespielt ${played})` : ''}`;
  } else if (lower.includes('aufgabe durch gast') || lower.includes('aufgabe gast')) {
    outcome = 'away_retired';
    note = 'Aufgabe durch Gast';
  } else if (
    lower.includes('aufgabe durch heim') ||
    lower.includes('aufgabe heim')
  ) {
    outcome = 'home_retired';
    note = 'Aufgabe durch Heim';
  } else if (
    lower.includes('kampflos') ||
    lower.includes('nichtantritt') ||
    lower.includes('ohne spiel') ||
    lower.includes('w.o.')
  ) {
    if (homeEmpty && awayEmpty) {
      outcome = 'double_walkover';
      note = 'Beidseitig kampflos';
    } else if (homeEmpty) {
      outcome = 'away_walkover_win';
      note = 'Kampflos (Heim nicht angetreten)';
    } else if (awayEmpty) {
      outcome = 'home_walkover_win';
      note = 'Kampflos (Gast nicht angetreten)';
    } else {
      const wins = countSetsWon(sets);
      outcome =
        wins.home > wins.away
          ? 'home_walkover_win'
          : wins.away > wins.home
            ? 'away_walkover_win'
            : 'double_walkover';
      note = text;
    }
  } else if (!text) {
    // Not entered yet. A discipline without play has its own text on turnier.de.
    return { sets: [], outcome };
  } else if (sets.length === 0 && homeEmpty && awayEmpty) {
    outcome = 'double_walkover';
    note = 'Nicht ausgetragen';
  } else if (sets.length === 2 && sets[0].home === 0 && sets[0].away === 0 && sets[1].home === 0 && sets[1].away === 0) {
    outcome = 'double_walkover';
    note = 'Beidseitig kampflos';
  } else if (
    sets.length === 2 &&
    sets[0].home === 21 &&
    sets[0].away === 0 &&
    sets[1].home === 21 &&
    sets[1].away === 0 &&
    awayEmpty
  ) {
    outcome = 'home_walkover_win';
    note = 'Kampflos (Gast nicht angetreten)';
  } else if (
    sets.length === 2 &&
    sets[0].home === 0 &&
    sets[0].away === 21 &&
    sets[1].home === 0 &&
    sets[1].away === 21 &&
    homeEmpty
  ) {
    outcome = 'away_walkover_win';
    note = 'Kampflos (Heim nicht angetreten)';
  } else if (isFinalResult(sets)) {
    return { sets, outcome: 'completed' };
  } else {
    return unclear;
  }

  // For walkover outcomes, keep sets empty so scoring.ts computes official 42:0 / 0:42 / 0:0
  if (
    outcome === 'home_walkover_win' ||
    outcome === 'away_walkover_win' ||
    outcome === 'double_walkover'
  ) {
    return { sets: [], outcome, note };
  }

  // A retirement. The side that gives up cannot have two won sets.
  const wins = countSetsWon(sets);
  if ((outcome === 'home_retired' ? wins.home : wins.away) >= 2) return unclear;
  return { sets: sets.filter(isPossibleSet).slice(0, 3), outcome, note };
}

function summarizeParsedDisciplines(disciplines) {
  let home = 0;
  let away = 0;
  let decided = 0;
  for (const d of disciplines) {
    if (d.outcome === 'home_walkover_win' || d.outcome === 'away_retired') {
      home++;
      decided++;
    } else if (
      d.outcome === 'away_walkover_win' ||
      d.outcome === 'home_retired'
    ) {
      away++;
      decided++;
    } else if (d.outcome === 'double_walkover') {
      decided++;
    } else if (d.outcome === 'completed') {
      const w = countSetsWon(d.sets);
      if (w.home === 2) home++;
      else if (w.away === 2) away++;
      decided++;
    }
  }
  return { home, away, decided };
}

/** The page of a group also has a table of its matches. */
const STANDINGS_TABLE = 'table.ruler:not(.matches)';

function parseStandingsFromDrawHtml($d) {
  const rows = [];
  const table = $d(STANDINGS_TABLE).first();
  if (!table.length) return rows;

  table.find('tbody tr').each((idx, tr) => {
    const cls = ($d(tr).attr('class') || '').toLowerCase();
    const tds = $d(tr)
      .children('td')
      .map((__, td) => $d(td).text().replace(/\s+/g, ' ').trim())
      .get();
    if (tds.length < 18) return;

    const toInt = (v) => {
      const n = Number.parseInt(String(v || '0'), 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    const teamName = tds[1];
    if (!teamName) return;

    let zone = 'none';
    if (cls.includes('promote')) zone = 'promotion';
    else if (cls.includes('demote')) zone = 'relegation';

    rows.push({
      rank: toInt(tds[0]) || idx + 1,
      teamName,
      isBvm: /^1\.\s*BV\s*Mülheim/i.test(teamName),
      played: toInt(tds[2]),
      leaguePointsFor: toInt(tds[3]),
      leaguePointsAgainst: toInt(tds[5]),
      wins: toInt(tds[6]),
      draws: toInt(tds[7]),
      losses: toInt(tds[8]),
      matchesFor: toInt(tds[9]),
      matchesAgainst: toInt(tds[11]),
      setsFor: toInt(tds[12]),
      setsAgainst: toInt(tds[14]),
      pointsFor: toInt(tds[15]),
      pointsAgainst: toInt(tds[17]),
      zone,
    });
  });

  return rows;
}

function buildEnrichedHalls(venues, ties) {
  const homeClubs = new Map();
  for (const tie of ties) {
    const club = String(tie.homeTeamName || '')
      .replace(/\s+(?:[JSM]\d+|\d+)$/i, '')
      .trim();
    if (!tie.venueId || !club) continue;
    const counts = homeClubs.get(tie.venueId) ?? new Map();
    counts.set(club, (counts.get(club) ?? 0) + 1);
    homeClubs.set(tie.venueId, counts);
  }
  /** Several clubs can share a hall. The one with the most home matches gives the name. */
  const mainClubOf = (venueId) => {
    const [first, second] = [...(homeClubs.get(venueId) ?? [])].sort(
      (a, b) => b[1] - a[1],
    );
    return first && first[1] !== second?.[1] ? first[0] : undefined;
  };

  return venues
    .map((v) => {
      if (v.id === 'ludwig-wolker') {
        return {
          ...v,
          clubAffiliation: '1. BV Mülheim',
          isHomeHall: true,
          courtCount: v.courtCount ?? 9,
          notes:
            v.notes ??
            'Heimhalle 1. BV Mülheim (Senioren 2–7). Parkplätze direkt an der Ludwig-Wolker-Straße; Hallenzugang über den Schulhof.',
        };
      }
      if (v.id === 'westenergie') {
        return {
          ...v,
          clubAffiliation: '1. BV Mülheim',
          isHomeHall: true,
          courtCount: v.courtCount ?? 12,
          notes:
            v.notes ??
            'Bundesliga-Heimhalle (1. BV Mülheim 1). Großer Parkplatz direkt an den Sportstätten.',
        };
      }
      const clubAffiliation = mainClubOf(v.id);
      return {
        ...v,
        ...(clubAffiliation ? { clubAffiliation } : {}),
        isHomeHall: false,
      };
    })
    .sort((a, b) => {
      if (a.isHomeHall !== b.isHomeHall) return a.isHomeHall ? -1 : 1;
      const cityCmp = a.city.localeCompare(b.city, 'de');
      if (cityCmp !== 0) return cityCmp;
      return a.name.localeCompare(b.name, 'de');
    });
}

function buildTeamRosters(teams, vrlByTeamId) {
  return teams.map((team) => {
    const detailed = vrlByTeamId?.get(team.id);
    if (detailed) {
      return detailed;
    }
    return {
      teamId: team.id,
      season: team.season,
      men: team.roster
        .filter((p) => p.gender === 'm')
        .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
        .map((p, idx) => {
          const localRank = p.rank ?? idx + 1;
          return {
            id: p.id,
            teamNumber: team.number,
            vrlRank: localRank,
            rangCode: `${team.number}-${localRank}`,
            teamLocalRank: localRank,
            rank: localRank,
            gender: 'M',
            name: `${p.firstName} ${p.lastName}`,
            firstName: p.firstName,
            lastName: p.lastName,
            aktiv: true,
            bemerkungen: '',
          };
        }),
      women: team.roster
        .filter((p) => p.gender === 'w')
        .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
        .map((p, idx) => {
          const localRank = p.rank ?? idx + 1;
          return {
            id: p.id,
            teamNumber: team.number,
            vrlRank: localRank,
            rangCode: `${team.number}-${localRank}`,
            teamLocalRank: localRank,
            rank: localRank,
            gender: 'F',
            name: `${p.firstName} ${p.lastName}`,
            firstName: p.firstName,
            lastName: p.lastName,
            aktiv: true,
            bemerkungen: '',
          };
        }),
    };
  });
}

/**
 * Full official sync from dbv.turnier.de (all teams of the club, rosters, venues,
 * schedules, standings tables & complete scorecards). `knownTeams` are the teams
 * of the last run.
 */
async function syncFromDbvTurnier(
  tournamentId,
  clubId,
  seasonMeta,
  knownTeams = [],
) {
  const { load } = await import('cheerio');
  const baseUrl = 'https://dbv.turnier.de';
  const ua = 'BVM-Liga-Club-Sync/1.0 (+https://github.com/diprajkadlag/bvm-liga)';

  console.log(
    `[sync:dbv] Verbinde mit dbv.turnier.de (saison=${seasonMeta.id}, id=${tournamentId}, club=${clubId})…`,
  );

  // 1. GDPR Basic Functionality Cookie Handshake (no tracking cookies requested)
  const form = new URLSearchParams({
    ReturnUrl: `/sport/league/club?id=${tournamentId}&club=${clubId}`,
    SettingsOpen: 'false',
    CookiePurposes: '1',
  });
  const cookieHeader = await withRetry(async () => {
    const res = await fetchWithTimeout(`${baseUrl}/cookiewall/Save`, {
      method: 'POST',
      body: form,
      redirect: 'manual',
      headers: {
        'User-Agent': ua,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
    const cookies = (res.headers.getSetCookie?.() || [])
      .map((c) => c.split(';')[0])
      .join('; ');
    if (!cookies) {
      throw new Error('Cookie-Session von dbv.turnier.de konnte nicht erstellt werden.');
    }
    return cookies;
  });

  /**
   * Loads one page. An error page with status 200 and a page that was cut on its
   * way have no `selector` table or no end, and count as failed.
   */
  const loadPage = (relPath, selector, headings) =>
    withRetry(async () => {
      const abs = relPath.startsWith('http')
        ? relPath
        : `${baseUrl}${relPath.startsWith('/') ? '' : '/sport/'}${relPath.replace(/^\.\.\//, '')}`;
      const res = await fetchWithTimeout(abs, {
        headers: { 'User-Agent': ua, Cookie: cookieHeader },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} beim Abruf von ${abs}`);
      }
      const $ = load(res.body);
      const tables = $(selector);
      if (!/<\/html>\s*$/i.test(res.body) || tables.length === 0) {
        throw new Error(`Seite ist nicht vollständig: ${abs}`);
      }
      if (headings) {
        tables.each((_, table) => checkHeadings($, table, headings));
      }
      return $;
    });

  /** A page that still fails after all tries: the data of the last run stay. */
  const keepOldData = (what, err) => {
    if (err instanceof NewTableFormError) throw err;
    warn(`${what}: ${err instanceof Error ? err.message : String(err)}`);
  };

  // 2. Fetch the teams of the club
  const $t = await loadPage(
    `/sport/clubteams.aspx?id=${tournamentId}&cid=${clubId}`,
    'table.ruler',
    TABLE_HEADINGS.teams,
  );
  const venuesMap = new Map();

  const registerVenue = (rawVenueStr) => {
    const parsed = parseVenueString(rawVenueStr);
    if (!parsed) return null;
    if (!venuesMap.has(parsed.id)) {
      venuesMap.set(parsed.id, parsed);
    }
    return parsed;
  };

  const clubTeamsMeta = [];
  const youthMeta = [];
  $t('table.ruler tbody tr').each((_, tr) => {
    const tds = $t(tr).children('td');
    if (tds.length < 3) return;
    const name = $t(tds[0]).text().replace(/\s+/g, ' ').trim();
    const seniorMatch = name.match(/^1\.\s*BV\s*Mülheim\s+(\d+)$/i);
    const youthMatch = name.match(/^1\.\s*BV\s*Mülheim\s+([JSM])(\d+)$/i);
    if (!seniorMatch && !youthMatch) {
      warn(`Unbekannte Mannschaft "${name}" in der Vereinsliste. Sie wird nicht übernommen.`);
      return;
    }

    const teamHref = $t(tds[0]).find('a').first().attr('href') || '';
    const extIdMatch = teamHref.match(/team=(\d+)/);
    const extTeamId = extIdMatch ? extIdMatch[1] : null;
    if (!extTeamId) return;

    const divRaw = $t(tds[1]).text().replace(/\s+/g, ' ').trim();
    const { division, staffelCode } = parseDivisionLabel(divRaw);
    const group = parseGroup(divRaw);
    const venueRaw = $t(tds[2]).text().replace(/\s+/g, ' ').trim();
    const venue = registerVenue(venueRaw);

    if (seniorMatch) {
      const teamNum = Number(seniorMatch[1]);
      clubTeamsMeta.push({
        teamNum,
        id: `bvm-${teamNum}`,
        name: `1. BV Mülheim ${teamNum}`,
        shortName: `BVM ${teamNum}`,
        badgeCode: String(teamNum),
        category: 'senioren',
        scoringFormat: 'nrw-8-21',
        extTeamId,
        division,
        staffelCode,
        ...group,
        defaultVenueId: venue?.id || 'westenergie',
        externalUrl: `${baseUrl}/sport/team.aspx?id=${tournamentId}&team=${extTeamId}`,
      });
    } else if (youthMatch) {
      const prefix = youthMatch[1].toUpperCase();
      const suffixNum = Number(youthMatch[2]);
      const ageMatch =
        division.match(/\b(U19|U17|U15|U13|U11)\b/i) ||
        (staffelCode || '').match(/\b(U19|U17|U15|U13|U11)\b/i);
      const ageGroup = ageMatch
        ? ageMatch[1].toUpperCase()
        : prefix === 'J'
          ? 'U19'
          : prefix === 'S'
            ? 'U15'
            : 'U19';
      const badgeCode = `${prefix}${suffixNum}`;
      youthMeta.push({
        id: `bvm-${prefix.toLowerCase()}${suffixNum}`,
        name: `1. BV Mülheim ${badgeCode}`,
        shortName: `BVM ${badgeCode}`,
        badgeCode,
        ageGroup,
        category: 'jugend',
        scoringFormat: prefix === 'M' ? 'nrw-6-21' : 'nrw-8-21',
        extTeamId,
        division,
        staffelCode,
        ...group,
        defaultVenueId: venue?.id || 'ludwig-wolker',
        externalUrl: `${baseUrl}/sport/team.aspx?id=${tournamentId}&team=${extTeamId}`,
      });
    }
  });

  // A known team that is missing in the list keeps its data and its number
  const missingTeams = knownTeams.filter(
    (known) => ![...clubTeamsMeta, ...youthMeta].some((t) => t.id === known.id),
  );
  if (missingTeams.length > 0) {
    warn(
      `Mannschaften fehlen in der Vereinsliste von turnier.de. Ihre Daten bleiben: ${missingTeams.map((t) => t.name).join(', ')}`,
    );
  }

  const youthCodes = [...youthMeta, ...missingTeams]
    .map((t) => t.badgeCode)
    .filter(isYouthCode)
    .sort((a, b) => youthPlace(a) - youthPlace(b));
  clubTeamsMeta.push(
    ...youthMeta.map((t) => ({
      ...t,
      teamNum: youthCodes.indexOf(t.badgeCode) + 1,
    })),
  );
  clubTeamsMeta.sort(
    (a, b) => b.category.localeCompare(a.category) || a.teamNum - b.teamNum,
  );

  const seniorCount = clubTeamsMeta.filter((t) => t.category === 'senioren').length;
  const youthCount = clubTeamsMeta.filter((t) => t.category === 'jugend').length;
  console.log(
    `[sync:dbv] ${clubTeamsMeta.length} Teams gefunden (${seniorCount} Senioren, ${youthCount} Jugend).`,
  );

  // 3. Fetch official VRL ranked rosters (teamrankingplayers.aspx) for each team
  const teams = [];
  const vrlByTeamId = new Map();
  const teamNumbers = [
    ...clubTeamsMeta,
    ...missingTeams.map((t) => ({ badgeCode: t.badgeCode, teamNum: t.number })),
  ];
  for (const meta of clubTeamsMeta) {
    let players = { men: [], women: [] };
    try {
      const $p = await loadPage(
        `/sport/teamrankingplayers.aspx?id=${tournamentId}&tid=${meta.extTeamId}`,
        'table.ruler',
        TABLE_HEADINGS.players,
      );
      players = parsePlayerLists($p, meta, teamNumbers);
    } catch (err) {
      keepOldData(`Meldeliste ${meta.name}`, err);
    }

    vrlByTeamId.set(meta.id, {
      teamId: meta.id,
      season: seasonMeta.shortLabel,
      ...players,
    });

    teams.push({
      id: meta.id,
      number: meta.teamNum,
      name: meta.name,
      shortName: meta.shortName,
      badgeCode: meta.badgeCode,
      ...(meta.ageGroup ? { ageGroup: meta.ageGroup } : {}),
      category: meta.category,
      season: seasonMeta.shortLabel,
      division: meta.division,
      ...(meta.staffelCode ? { staffelCode: meta.staffelCode } : {}),
      ...(meta.groupCode ? { groupCode: meta.groupCode } : {}),
      ...(meta.groupNumber ? { groupNumber: meta.groupNumber } : {}),
      scoringFormat: meta.scoringFormat,
      defaultVenueId: meta.defaultVenueId,
      roster: [...players.men, ...players.women].map((p) => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        gender: p.gender === 'F' ? 'w' : 'm',
        rank: p.rank,
      })),
      externalUrl: meta.externalUrl,
    });
    console.log(
      `[sync:dbv] VRL ${meta.name}: ${players.men.length} Herren, ${players.women.length} Damen` +
        (players.fromOtherTeams
          ? `, ${players.fromOtherTeams.men.length + players.fromOtherTeams.women.length} aus anderen Mannschaften.`
          : '.'),
    );
    await sleep(100);
  }

  // 4. Fetch schedules for each team (teams 1 & 2 may be Bundesliga -> 0 draw matches here)
  const rawFixtures = [];
  const matchPagesToFetch = [];

  for (const meta of clubTeamsMeta) {
    let $m;
    try {
      $m = await loadPage(
        `/sport/teammatches.aspx?id=${tournamentId}&team=${meta.extTeamId}`,
        'table.matches',
        TABLE_HEADINGS.matches,
      );
    } catch (err) {
      keepOldData(`Spielplan ${meta.name}`, err);
      continue;
    }
    let teamCount = 0;

    $m('table.matches tbody tr').each((_, tr) => {
      const tds = $m(tr)
        .children('td')
        .map((__, td) => $m(td).text().replace(/\s+/g, ' ').trim())
        .get();
      if (tds.length < 10) return;

      const href = $m(tr).find('a[href*="teammatch"]').first().attr('href') || '';
      const matchIdMatch = href.match(/match=(\d+)/);
      if (!matchIdMatch) return;
      const matchId = matchIdMatch[1];

      const scheduledAt = parseGermanDateTimeToIso(tds[1]) ?? undefined;
      const matchday = Number(tds[3]) || 1;
      const homeTeamName = tds[6];
      const awayTeamName = tds[8];
      const scoreText = tds[9] || '';
      const venueRaw = tds[11] || '';
      const venue = registerVenue(venueRaw);

      // Two own teams can play against each other, so the full name counts first
      const isHome =
        homeTeamName === meta.name ||
        (awayTeamName !== meta.name &&
          /^1\.\s*BV\s*Mülheim/i.test(homeTeamName));
      const opponentName = isHome ? awayTeamName : homeTeamName;
      const fixtureId = `${seasonMeta.id}-${meta.id}-m${matchId}`;
      if (!scheduledAt) {
        warn(`${fixtureId} hat auf turnier.de keinen Termin. Ein schon bekannter Termin bleibt.`);
      }

      // A withdrawn team is struck through: the match does not take place and does not count
      const isCancelled =
        $m(tr).find('a.teamname s').length > 0 ||
        $m(tr).children('td').eq(9).find('s').length > 0;
      const parsedScore = isCancelled
        ? null
        : parseOfficialScoreCell(scoreText, getDisciplineOrder(meta.scoringFormat).length);
      const isScoreUnknown = Boolean(scoreText) && !isCancelled && !parsedScore;
      if (isScoreUnknown) {
        warn(`Unbekanntes Ergebnis "${scoreText}" bei ${fixtureId}. Es wird nicht übernommen.`);
      }
      const officialHeadlineScore = parsedScore
        ? { home: parsedScore.home, away: parsedScore.away }
        : undefined;
      const tieWalkover =
        parsedScore?.withoutPlay && parsedScore.home !== parsedScore.away
          ? parsedScore.home > parsedScore.away
            ? 'home_walkover_win'
            : 'away_walkover_win'
          : isScoreUnknown
            ? undefined
            : null;

      const fixture = {
        id: fixtureId,
        extMatchId: matchId,
        extHref: href,
        extScoringFormat: meta.scoringFormat,
        season: seasonMeta.shortLabel,
        teamId: meta.id,
        category: meta.category,
        matchday,
        scheduledAt,
        isHome,
        homeTeamName,
        awayTeamName,
        opponentName,
        venueId: venue?.id ?? (isHome ? meta.defaultVenueId : undefined),
        status: isCancelled
          ? 'cancelled'
          : officialHeadlineScore
            ? 'completed'
            : scheduledAt
              ? 'scheduled'
              : 'postponed',
        isResultEmpty: !isCancelled && !scoreText,
        tieWalkover,
        disciplines: createEmptyDisciplines(meta.scoringFormat),
        ...(officialHeadlineScore ? { officialHeadlineScore } : {}),
        revision: officialHeadlineScore ? 2 : 1,
        updatedAt: new Date().toISOString(),
        syncSource: 'github-sync',
      };

      rawFixtures.push(fixture);
      teamCount++;
      // A match without play has no scorecard, but it can have comments
      const hasScorecard = Boolean(officialHeadlineScore) && !tieWalkover;
      const hasComments = $m(tr).find('img.icon_comment').length > 0;
      if (hasScorecard || hasComments) {
        matchPagesToFetch.push({ fixture, hasScorecard });
      }
    });

    const own = matchPagesToFetch.filter((p) => p.fixture.teamId === meta.id);
    console.log(
      `[sync:dbv] ${meta.name}: ${teamCount} Begegnungen (${own.filter((p) => p.hasScorecard).length} mit Ergebnis).`,
    );
    await sleep(100);
  }

  // 5. Fetch the match pages: complete scorecards (8-match standard & 6-match Mini) and comments
  console.log(
    `[sync:dbv] Lade ${matchPagesToFetch.length} Spielseiten (Spielberichte und Kommentare)…`,
  );
  const comments = {};
  const unreadablePages = new Set();

  await mapWithConcurrency(matchPagesToFetch, 3, async ({ fixture, hasScorecard }) => {
    try {
      const $d = await loadPage(
        `/sport/${fixture.extHref}`,
        'table.matches',
        TABLE_HEADINGS.scorecard,
      );
      findCommentTable($d).each((_, table) =>
        checkHeadings($d, table, TABLE_HEADINGS.comments),
      );

      const matchComments = parseMatchComments($d);
      if (matchComments.length > 0) comments[fixture.id] = matchComments;
      if (!hasScorecard) return;

      const incidentNote = parseIncidentNote($d);

      const byCode = new Map();
      $d('table.matches > tbody > tr').each((_, tr) => {
        const tds = $d(tr).children('td');
        if (tds.length < 5) return;
        const codeRaw = $d(tds[0]).text().replace(/\s+/g, '').toUpperCase();
        const code = DBV_CODE_MAP[codeRaw];
        if (!code) return;

        const expectedSlots = code.includes('E') ? 1 : 2;
        const homePlayers = $d(tds[1])
          .find('a')
          .map((__, a) => $d(a).text().replace(/\s+/g, ' ').trim())
          .get()
          .filter(Boolean)
          .slice(0, expectedSlots);
        const awayPlayers = $d(tds[3])
          .find('a')
          .map((__, a) => $d(a).text().replace(/\s+/g, ' ').trim())
          .get()
          .filter(Boolean)
          .slice(0, expectedSlots);

        while (homePlayers.length < expectedSlots) homePlayers.push('');
        while (awayPlayers.length < expectedSlots) awayPlayers.push('');

        const scoreCell = $d(tds[4]).text().replace(/\s+/g, ' ').trim();
        const { sets, outcome, note } = parseDisciplineScoreCell(
          scoreCell,
          homePlayers,
          awayPlayers,
        );

        byCode.set(code, {
          code,
          homePlayers,
          awayPlayers,
          sets,
          outcome,
          ...(note ? { note: toNote(note) } : {}),
          updatedAt: fixture.scheduledAt,
        });
      });

      // turnier.de shows a row for each discipline, also before the entry of the results
      const disciplineOrder = getDisciplineOrder(fixture.extScoringFormat);
      const missing = disciplineOrder.filter((code) => !byCode.has(code));
      if (missing.length > 0) {
        throw new Error(`Im Spielbericht fehlen Disziplinen: ${missing.join(', ')}`);
      }

      // Attach the note of the page head to the discipline that it names
      if (incidentNote) {
        const entries = Array.from(byCode.values());
        const specialEntries = entries.filter(
          (d) =>
            d.outcome === 'home_retired' ||
            d.outcome === 'away_retired' ||
            d.outcome === 'home_walkover_win' ||
            d.outcome === 'away_walkover_win',
        );
        const labelPatterns = {
          '1HD': /\b1\.\s*HD\b|\bHD\s*1\b/i,
          '2HD': /\b2\.\s*HD\b|\bHD\s*2\b/i,
          DD: /\bDD\b|Damendoppel/i,
          '1HE': /\b1\.\s*HE\b|\bHE\s*1\b/i,
          '2HE': /\b2\.\s*HE\b|\bHE\s*2\b/i,
          '3HE': /\b3\.\s*HE\b|\bHE\s*3\b/i,
          DE: /\bDE\b|Dameneinzel/i,
          GD: /\bGD\b|Mixed/i,
          '1D': /\b1\.\s*D\b|Doppel\s*1/i,
          '2D': /\b2\.\s*D\b|Doppel\s*2/i,
          '1E': /\b1\.\s*E\b|Einzel\s*1/i,
          '2E': /\b2\.\s*E\b|Einzel\s*2/i,
          '3E': /\b3\.\s*E\b|Einzel\s*3/i,
          '4E': /\b4\.\s*E\b|Einzel\s*4/i,
        };
        const isNamed = (d) => labelPatterns[d.code]?.test(incidentNote);
        let targets = specialEntries.filter(isNamed);
        if (targets.length === 0 && specialEntries.length === 1) {
          targets = specialEntries;
        }
        // Some clubs enter a retirement as a normal result, for example 21-14 21-0
        if (targets.length === 0 && entries.filter(isNamed).length === 1) {
          targets = entries.filter(isNamed);
        }
        for (const d of targets) d.note = incidentNote;
      }

      fixture.disciplines = disciplineOrder.map((code) => byCode.get(code));
    } catch (err) {
      keepOldData(fixture.id, err);
      unreadablePages.add(fixture.id);
    }
  });

  // Clean internal helper properties before writing
  const cleanTies = rawFixtures.map(
    ({ extMatchId: _e, extHref: _h, extScoringFormat: _f, ...rest }) => rest,
  );
  const rosters = buildTeamRosters(teams, vrlByTeamId);

  // 6. Fetch official division standings (draw.aspx) for each team
  const standings = [];
  const nowIso = new Date().toISOString();
  for (const meta of clubTeamsMeta) {
    try {
      const $tp = await loadPage(
        `/sport/team.aspx?id=${tournamentId}&team=${meta.extTeamId}`,
        'body',
      );
      const drawHref = $tp('a[href*="draw.aspx"]').first().attr('href') || '';
      if (!drawHref) {
        standings.push({
          teamId: meta.id,
          season: seasonMeta.shortLabel,
          division: meta.division,
          ...(meta.staffelCode ? { staffelCode: meta.staffelCode } : {}),
          sourceUrl: meta.externalUrl,
          updatedAt: nowIso,
          rows: [],
        });
        continue;
      }

      const normalizedDrawPath = drawHref.replace(/^\.\.\//, '').replace(/^\/?sport\//, '');
      const drawUrl = `${baseUrl}/sport/${normalizedDrawPath}`;
      const $d = await loadPage(
        drawUrl,
        STANDINGS_TABLE,
        TABLE_HEADINGS.standings,
      );
      const rows = parseStandingsFromDrawHtml($d);

      standings.push({
        teamId: meta.id,
        season: seasonMeta.shortLabel,
        division: meta.division,
        ...(meta.staffelCode ? { staffelCode: meta.staffelCode } : {}),
        sourceUrl: drawUrl,
        updatedAt: nowIso,
        rows,
      });
      console.log(
        `[sync:dbv] Tabelle ${meta.name} (${meta.division}): ${rows.length} Teams.`,
      );
      await sleep(100);
    } catch (err) {
      keepOldData(`Tabelle ${meta.name}`, err);
      standings.push({
        teamId: meta.id,
        season: seasonMeta.shortLabel,
        division: meta.division,
        ...(meta.staffelCode ? { staffelCode: meta.staffelCode } : {}),
        sourceUrl: meta.externalUrl,
        updatedAt: nowIso,
        rows: [],
      });
    }
  }

  return {
    venues: Array.from(venuesMap.values()),
    teams,
    rosters,
    standings,
    ties: cleanTies,
    comments,
    unreadablePages,
    matchUrl: `${baseUrl}/sport/teammatch.aspx?id=${tournamentId}&match=`,
  };
}

async function fetchIncomingFixtures(sourceType, sourceUrl) {
  if (!sourceUrl) return [];

  if (sourceType === 'json') {
    const res = await fetchWithTimeout(sourceUrl);
    if (!res.ok) throw new Error(`JSON source returned HTTP ${res.status}`);
    const data = JSON.parse(res.body);
    return Array.isArray(data) ? data : [];
  }

  if (sourceType === 'csv') {
    const res = await fetchWithTimeout(sourceUrl);
    if (!res.ok) throw new Error(`CSV source returned HTTP ${res.status}`);
    return parseCsvFixtures(res.body);
  }

  if (sourceType === 'turnier') {
    try {
      const { load } = await import('cheerio');
      const res = await fetchWithTimeout(sourceUrl, {
        headers: {
          'User-Agent': 'BVM-Liga-Club-Sync/1.0 (+https://github.com)',
          Accept: 'text/html',
        },
      });
      if (!res.ok) {
        console.warn(
          `[sync:turnier] Quelle nicht erreichbar (HTTP ${res.status}) — überspringe ohne Fehler.`,
        );
        return [];
      }
      const $ = load(res.body);
      const parsed = [];
      $('tr.matchrow, .matches .match-item').each((idx, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim();
        const scoreMatch = text.match(/(\d)\s*[-:]\s*(\d)/);
        if (!scoreMatch) return;
        const idAttr = $(el).attr('data-match-id') || `turnier-auto-${idx + 1}`;
        parsed.push({
          id: idAttr,
          officialHeadlineScore: {
            home: Number(scoreMatch[1]),
            away: Number(scoreMatch[2]),
          },
        });
      });
      console.log(`[sync:turnier] ${parsed.length} Einträge erkannt.`);
      return parsed;
    } catch (err) {
      console.warn(`[sync:turnier] Fail-soft: ${err.message}`);
      return [];
    }
  }

  console.warn(
    `[sync] Unbekannter SYNC_SOURCE_TYPE "${sourceType}" — überspringe.`,
  );
  return [];
}

async function runCli() {
  const dryRun = process.argv.includes('--dry-run');
  const allowArchived = process.argv.includes('--allow-archived');
  const seasonArg = process.argv.find((a) => a.startsWith('--season='));
  const requestedSeasonId = seasonArg ? seasonArg.slice('--season='.length) : '';

  const { season: activeSeason, dataDir: activeDataDir } = requestedSeasonId
    ? loadSeasonById(requestedSeasonId)
    : loadActiveSeason();

  if (activeSeason.status === 'archived' && !allowArchived) {
    throw new Error(
      `Saison ${activeSeason.id} ist archiviert und schreibgeschützt. Für manuellen Archiv-Backfill --allow-archived angeben.`,
    );
  }

  const tiesPath = path.join(activeDataDir, 'ties.json');
  const teamsPath = path.join(activeDataDir, 'teams.json');
  const venuesPath = path.join(activeDataDir, 'venues.json');
  const hallsPath = path.join(activeDataDir, 'halls.json');
  const rostersPath = path.join(activeDataDir, 'rosters.json');
  const standingsPath = path.join(activeDataDir, 'standings.json');
  const commentsPath = path.join(activeDataDir, 'comments.json');

  console.log(
    requestedSeasonId
      ? `[sync] Manuelle Ziel-Saison aus seasons.json: ${activeSeason.id} (${activeSeason.label}, status=${activeSeason.status}).`
      : `[sync] Aktive Saison aus seasons.json: ${activeSeason.id} (${activeSeason.label}) — archivierte Ordner bleiben unberührt.`,
  );

  const sourceArg = process.argv.find((a) => a.startsWith('--source='));
  const sourceType = (
    (sourceArg ? sourceArg.slice('--source='.length) : process.env.SYNC_SOURCE_TYPE) ||
    activeSeason.turnierDeConfig?.sourceType ||
    'json'
  ).toLowerCase();
  const sourceUrl =
    process.env.SYNC_SOURCE_URL ||
    activeSeason.turnierDeConfig?.sourceUrl ||
    '';
  const tournamentId = activeSeason.turnierDeConfig?.tournamentId;
  const clubId = activeSeason.turnierDeConfig?.clubId;
  const seasonLabel = activeSeason.shortLabel || activeSeason.id.replace('-', '/');

  const existingTies = fs.existsSync(tiesPath)
    ? JSON.parse(fs.readFileSync(tiesPath, 'utf8'))
    : [];

  if (sourceType === 'dbv-turnier') {
    if (!tournamentId || !clubId) {
      throw new Error(
        `In seasons.json fehlt tournamentId oder clubId für die Saison ${activeSeason.id}.`,
      );
    }

    const readExisting = (filePath) =>
      fs.existsSync(filePath)
        ? JSON.parse(fs.readFileSync(filePath, 'utf8'))
        : [];

    const synced = await syncFromDbvTurnier(
      tournamentId,
      clubId,
      { id: activeSeason.id, shortLabel: seasonLabel },
      readExisting(teamsPath),
    );

    if (synced.ties.length === 0) {
      throw new Error(
        'Keine Begegnung auf turnier.de gelesen (keine Dateien überschrieben).',
      );
    }

    const teams = keepPreviousWhenEmpty(
      readExisting(teamsPath),
      synced.teams,
      (t) => !t.roster?.length,
    ).sort(
      (a, b) => b.category.localeCompare(a.category) || a.number - b.number,
    );
    // One table and one roster for each team, in the order of the teams
    const oneForEachTeam = (entries) =>
      teams.flatMap((team) => entries.filter((e) => e.teamId === team.id));
    const standings = oneForEachTeam(
      keepPreviousWhenEmpty(
        readExisting(standingsPath),
        emptyWrongTables(readExisting(standingsPath), synced.standings),
        (s) => !s.rows?.length,
      ),
    );
    const rosters = oneForEachTeam(
      keepPreviousWhenEmpty(
        readExisting(rostersPath),
        synced.rosters,
        (r) => !r.men?.length && !r.women?.length,
      ),
    );

    const { keep, warnings } = findImplausibleLosses(
      existingTies,
      synced.ties,
      teams.map((t) => t.id),
    );
    warnings.forEach(warn);
    const incomingTies = synced.ties.filter((t) => !keep.has(t.id));
    const incomingIds = new Set(incomingTies.map((t) => t.id));

    // Keep any captain-locked existing ties from being overwritten
    const existingSameSource = existingTies.filter(
      (t) => t.lockedByCaptain || keep.has(t.id) || incomingIds.has(t.id),
    );
    const { ties, addedCount, updatedCount, skippedLockedCount } =
      mergeSyncedTies(existingSameSource, incomingTies, seasonLabel);

    // Halls of kept matches and teams must stay in the hall list
    const needed = new Set([
      ...ties.map((t) => t.venueId),
      ...teams.map((t) => t.defaultVenueId),
    ]);
    const known = new Set(synced.venues.map((v) => v.id));
    const venues = [
      ...synced.venues,
      ...readExisting(venuesPath).filter((v) => !known.has(v.id) && needed.has(v.id)),
    ].sort((a, b) => a.city.localeCompare(b.city, 'de'));
    const halls = buildEnrichedHalls(venues, ties);

    const postValidation = validateSyncPayload({
      venues,
      halls,
      teams,
      rosters,
      standings,
      ties,
    });
    if (!postValidation.valid) {
      throw new Error(
        `Merge-Validierung fehlgeschlagen (keine Dateien überschrieben): ${postValidation.errors.join(' | ')}`,
      );
    }

    const comments = mergeMatchComments(
      readExisting(commentsPath).comments ?? {},
      synced.comments,
      ties,
      (t) => synced.unreadablePages.has(t.id) || keep.has(t.id),
    );

    console.log(
      `[sync:dbv] Ergebnis (${activeSeason.id}): ${halls.length} Hallen, ${teams.length} Teams, ${standings.length} Tabellen, ${rosters.length} Meldelisten, ${ties.length} Begegnungen (+${addedCount} neu, ${updatedCount} aktualisiert, ${skippedLockedCount} durch Kapitän geschützt), Kommentare zu ${Object.keys(comments).length} Begegnungen.`,
    );

    if (dryRun) {
      console.log('[sync:dbv] Dry-Run: Keine Dateien geschrieben.');
      return;
    }

    fs.mkdirSync(activeDataDir, { recursive: true });
    writeJsonAtomic(venuesPath, venues);
    writeJsonAtomic(hallsPath, halls);
    writeJsonAtomic(teamsPath, teams);
    writeJsonAtomic(rostersPath, rosters);
    writeJsonAtomic(standingsPath, standings);
    writeJsonAtomic(tiesPath, ties);
    writeJsonAtomic(commentsPath, { matchUrl: synced.matchUrl, comments });
    console.log(
      `[sync:dbv] Atomar gespeichert in public/data/${activeSeason.id}/ (venues, halls, teams, rosters, standings, ties, comments).`,
    );
    return;
  }

  if (!sourceUrl) {
    console.log(
      `[sync] Keine SYNC_SOURCE_URL gesetzt — prüfe lokale Integrität (${activeSeason.id}: ${existingTies.length} Begegnungen OK)${dryRun ? ' [dry-run]' : ''}.`,
    );
    return;
  }

  const incoming = await fetchIncomingFixtures(sourceType, sourceUrl);
  if (!Array.isArray(incoming) || incoming.length === 0) {
    console.warn(
      `[sync] Leeres Ergebnis von Quelle (${sourceType}) — breche ohne Überschreiben ab.`,
    );
    return;
  }

  const { ties, addedCount, updatedCount, skippedLockedCount } =
    mergeSyncedTies(existingTies, incoming, seasonLabel);

  const validation = validateSyncPayload({ ties });
  if (!validation.valid) {
    throw new Error(
      `Validierung fehlgeschlagen (keine Dateien überschrieben): ${validation.errors.join(' | ')}`,
    );
  }

  console.log(
    `[sync] Ergebnis (${activeSeason.id}): +${addedCount} neu, ${updatedCount} aktualisiert, ${skippedLockedCount} durch Kapitän geschützt.`,
  );

  if (dryRun || (addedCount === 0 && updatedCount === 0)) {
    console.log(
      dryRun
        ? '[sync] Dry-Run: Keine Datei geschrieben.'
        : '[sync] Keine Änderungen erforderlich.',
    );
    return;
  }

  fs.mkdirSync(activeDataDir, { recursive: true });
  writeJsonAtomic(tiesPath, ties);
  console.log(`[sync] ${tiesPath} atomar aktualisiert.`);
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runCli().catch((err) => {
    console.error('[sync] Fehler:', err);
    process.exit(1);
  });
}
