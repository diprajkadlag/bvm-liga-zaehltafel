import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Button } from '../../design/Button';
import { Switch } from '../../design/Field';
import { IconAlert, IconCheck, IconPlus } from '../../design/icons';
import {
  DISCIPLINE_META,
  type DisciplineCode,
  type DisciplineMatch,
  type Team,
  type TeamRoster,
} from '../../types/domain';
import { joinGames, type RuleNote } from './lineupWords';
import {
  canStillPlay,
  findFreePlace,
  getGamesByName,
  getGenders,
  getName,
  getPlaces,
  getPlaceWord,
  getPool,
  playersKey,
  samePlace,
  type Gender,
  type Place,
  type PoolPlayer,
} from './namePool';
import type { Side } from './scoreWords';

export interface NameSource {
  isHomeBvm: boolean;
  bvmTeam?: Team;
  allTeams: Team[];
  rostersByTeamId?: Map<string, TeamRoster>;
}

export interface TypedCommitResult {
  ok: boolean;
  updated?: { code: DisciplineCode; side: Side; names: string[] };
}

interface NameGroup {
  title: string;
  players: PoolPlayer[];
}

const sameText = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('de-DE') === b.trim().toLocaleLowerCase('de-DE');

const contains = (name: string, query: string) =>
  name.toLocaleLowerCase('de-DE').includes(query.trim().toLocaleLowerCase('de-DE'));

/** The places of one team: the name of the game is painted, the plates slide in */
function Places({
  matches,
  side,
  active,
  fromGuest,
  notes,
  onChoose,
  onRepair,
}: {
  matches: DisciplineMatch[];
  side: Side;
  active: Place | null;
  fromGuest?: ReadonlySet<DisciplineCode>;
  notes: RuleNote[];
  onChoose: (place: Place) => void;
  onRepair?: () => void;
}) {
  return (
    <div className="places">
      {matches.map((match) => {
        const meta = DISCIPLINE_META[match.code];
        const isWrong = notes.some((n) => n.isError && n.codes.includes(match.code));
        return (
          <div
            key={match.code}
            className="places__game"
            role="group"
            aria-label={meta.fullLabel}
          >
            <span className="places__label">
              <abbr title={meta.fullLabel}>{meta.shortLabel}</abbr>
              {isWrong && <IconAlert />}
            </span>
            <div
              className="places__slots"
              data-pair={meta.playerSlots === 2 || undefined}
            >
              {getPlaces([match], side).map((place) => {
                const name = getName(matches, place);
                const isActive = samePlace(active, place);
                return (
                  <button
                    key={place.slot}
                    type="button"
                    className="place"
                    data-empty={!name || undefined}
                    data-active={isActive || undefined}
                    aria-pressed={isActive}
                    aria-label={`${meta.shortLabel} ${getPlaceWord(place)}: ${name || 'frei'}`}
                    onClick={() => onChoose(place)}
                  >
                    {name || getPlaceWord(place)}
                  </button>
                );
              })}
            </div>
            {fromGuest?.has(match.code) && (
              <p className="places__note">Vom Gegner eingetragen</p>
            )}
            {notes
              .filter((note) => note.code === match.code)
              .map((note) => (
                <div
                  key={note.text}
                  className="places__note"
                  data-error={note.isError || undefined}
                  role={note.isError ? 'alert' : undefined}
                >
                  <p>{note.text}</p>
                  {note.repair && onRepair && (
                    <Button kind="line" onClick={onRepair}>
                      {note.repair}
                    </Button>
                  )}
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}

function NamePlate({
  player,
  games,
  isChosen,
  isLate,
  onPick,
}: {
  player: PoolPlayer;
  games: DisciplineCode[];
  isChosen: boolean;
  /** The rules do not allow this person here. The plate is quiet, but not off. */
  isLate: boolean;
  onPick: () => void;
}) {
  const details = [player.from, games.length > 0 && joinGames(games)].filter(Boolean);
  return (
    <button
      type="button"
      className="pick name-plate"
      aria-pressed={isChosen}
      data-late={isLate || undefined}
      onClick={onPick}
    >
      <span className="pick__name">
        {player.name}
        {details.length > 0 && <span className="name-plate__games">{details.join(', ')}</span>}
      </span>
      {isChosen ? <IconCheck /> : player.rank && <span className="pick__rank">{player.rank}</span>}
    </button>
  );
}

/**
 * Who plays? Above are the places, below the name plates. A tap on a name puts
 * it into the marked place, and the mark moves on to the next free place. The
 * field finds a name, or takes a name that is on no list.
 */
export function NameBoard({
  matches,
  allMatches,
  sides,
  source,
  notes = [],
  opponentNotes = [],
  fromGuest,
  head,
  stepTitle,
  stepTitleRef,
  boardRef: externalBoardRef,
  commitRef,
  onQueryChange,
  compact = false,
  onChange,
  onRepair,
}: {
  /** One game, or all games of the match */
  matches: DisciplineMatch[];
  /** All games of the match, so counts and already-entered names stay accurate in single-game view */
  allMatches?: DisciplineMatch[];
  /** The teams on the board. The marked place moves through all of them. */
  sides: { side: Side; title?: string }[];
  source: NameSource;
  notes?: RuleNote[];
  opponentNotes?: RuleNote[];
  fromGuest?: ReadonlySet<DisciplineCode>;
  head?: ReactNode;
  stepTitle?: ReactNode;
  stepTitleRef?: RefObject<HTMLHeadingElement | null>;
  boardRef?: RefObject<HTMLDivElement | null>;
  /** Lets the parent commit a typed name into a free slot before step change or save */
  commitRef?: RefObject<(() => TypedCommitResult) | null>;
  onQueryChange?: (query: string) => void;
  /** Place doubles slots side by side so all 8 games stay scannable */
  compact?: boolean;
  onChange: (code: DisciplineCode, side: Side, names: string[]) => void;
  onRepair?: () => void;
}) {
  const { isHomeBvm, bvmTeam, allTeams, rostersByTeamId } = source;
  const bvmSide: Side = isHomeBvm ? 'home' : 'away';
  const scopeMatches = allMatches ?? matches;
  const places = sides.flatMap(({ side }) => getPlaces(matches, side));

  const [active, setActive] = useState<Place | null>(
    () => findFreePlace(matches, places, null) ?? places[0] ?? null,
  );
  const [query, setQuery] = useState('');
  const [noPlaceHint, setNoPlaceHint] = useState<string | null>(null);
  const [showLower, setShowLower] = useState(false);
  const internalBoardRef = useRef<HTMLDivElement>(null);
  const boardRef = externalBoardRef ?? internalBoardRef;
  const listRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);

  const pool = useMemo(
    () => getPool(bvmTeam, allTeams, rostersByTeamId),
    [bvmTeam, allTeams, rostersByTeamId],
  );

  const updateQuery = (next: string) => {
    setQuery(next);
    setNoPlaceHint(null);
    onQueryChange?.(next);
  };

  // The marked place and the first names are always in view
  const activeKey = active && `${active.code}-${active.side}-${active.slot}`;
  useEffect(() => {
    boardRef.current
      ?.querySelector('[data-active]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    listRef.current?.scrollTo({ top: 0 });
  }, [activeKey, boardRef]);

  const isBvmPlace = (active?.side ?? sides[0]?.side) === bvmSide;
  const match = active && matches.find((m) => m.code === active.code);
  const inGame = match ? match[playersKey(active.side)] : [];
  const games = active
    ? getGamesByName(scopeMatches, active.side)
    : new Map<string, DisciplineCode[]>();
  const everybody = [...pool.own, ...pool.lower];
  const genderOf = (name: string): Gender | null =>
    everybody.find((p) => sameText(p.name, name))?.gender ?? null;

  /** Names for the marked place, the most probable ones first */
  const getGroups = (): NameGroup[] => {
    if (!active) return [];
    const isFound = (p: PoolPlayer) => query.trim() === '' || contains(p.name, query);
    const known = [...games.keys()].filter((name) => {
      const others = (games.get(name) ?? []).filter((code) => code !== active.code);
      return others.length > 0 && canStillPlay(active.code, others);
    });

    if (!isBvmPlace) {
      const all = [...games.keys()].map((name) => ({ name, gender: null }));
      const isKnown = (p: PoolPlayer) => known.includes(p.name);
      return [
        { title: 'Schon eingetragen', players: all.filter((p) => isKnown(p) && isFound(p)) },
        { title: 'Spielen schon woanders', players: all.filter((p) => !isKnown(p) && isFound(p)) },
      ];
    }

    const partner = inGame.find((name, slot) => slot !== active.slot && name.trim()) ?? '';
    const genders = getGenders(active, partner, genderOf);
    const fits = (p: PoolPlayer) => p.gender === null || genders.includes(p.gender);
    const again: PoolPlayer[] = known
      .map((name) => everybody.find((p) => sameText(p.name, name)) ?? { name, gender: null })
      .filter((p) => fits(p) && isFound(p));
    const isAgain = (p: PoolPlayer) => again.some((other) => sameText(other.name, p.name));
    const rest = (list: PoolPlayer[], gender: Gender) =>
      list.filter((p) => p.gender === gender && !isAgain(p) && isFound(p));
    const isYouth = bvmTeam?.category === 'jugend';
    const words = isYouth ? { m: 'Jungen', w: 'Mädchen' } : { m: 'Herren', w: 'Damen' };
    const withLower = showLower || query.trim() !== '';
    return [
      { title: 'Heute schon dabei', players: again },
      ...genders.map((gender) => ({ title: words[gender], players: rest(pool.own, gender) })),
      ...(withLower
        ? [
            {
              title: 'Ersatz aus tieferen Mannschaften',
              players: genders.flatMap((gender) => rest(pool.lower, gender)),
            },
          ]
        : []),
    ];
  };
  const groups = getGroups().filter((group) => group.players.length > 0);
  const found = groups.flatMap((group) => group.players);
  const typed = query.trim();
  const isNewName = typed !== '' && !found.some((p) => sameText(p.name, typed));

  const pick = (
    name: string,
    targetPlace: Place | null = active,
    allowToggle = false,
  ) => {
    const placeToUse = targetPlace ?? places.at(-1) ?? null;
    if (!placeToUse) return;
    const targetMatch = matches.find((m) => m.code === placeToUse.code);
    if (!targetMatch) return;
    const current = targetMatch[playersKey(placeToUse.side)];
    const next = Array.from(
      { length: DISCIPLINE_META[placeToUse.code].playerSlots },
      (_, i) => current[i] ?? '',
    );
    const taken = next.findIndex((existing) => sameText(existing, name));
    updateQuery('');
    if (taken >= 0) {
      if (allowToggle && targetPlace === active) {
        // A second tap on a name plate takes it out again
        next[taken] = '';
        onChange(placeToUse.code, placeToUse.side, next);
        setActive({ ...placeToUse, slot: taken });
      }
      return;
    }
    next[placeToUse.slot] = name;
    onChange(placeToUse.code, placeToUse.side, next);
    const changed = matches.map((m) =>
      m.code === placeToUse.code ? { ...m, [playersKey(placeToUse.side)]: next } : m,
    );
    setActive(findFreePlace(changed, places, placeToUse));
  };

  const clearPlace = () => {
    if (!active) return;
    const next = [...inGame];
    next[active.slot] = '';
    onChange(active.code, active.side, next);
  };

  const choosePlace = (place: Place) => {
    setActive(place);
    updateQuery('');
    // Guest names are typed, so the keyboard comes at once
    if (place.side !== bvmSide && !getName(matches, place)) fieldRef.current?.focus();
  };

  const takeTyped = () => {
    if (!typed) return;
    const placeToUse = active ?? places.at(-1) ?? null;
    if (!placeToUse) return;
    if (!isBvmPlace || found.length === 0) pick(typed, placeToUse);
    else if (found.length === 1) pick(found[0]!.name, placeToUse);
    else pick(typed, placeToUse);
  };

  // Expose automatic commit for a typed name when the captain saves or changes steps without tapping "Übernehmen"
  useLayoutEffect(() => {
    if (!commitRef) return;
    commitRef.current = (): TypedCommitResult => {
      const name = query.trim();
      if (!name) return { ok: true };
      const activeMatch = active ? matches.find((m) => m.code === active.code) : undefined;
      const activeNames =
        active && activeMatch ? activeMatch[playersKey(active.side)] : [];
      if (active && activeNames.some((p) => sameText(p, name))) {
        updateQuery('');
        return { ok: true };
      }
      // Prefer active slot if empty, else a free slot in the active game on the same side.
      // Never cross into the opponent's side or a different game without asking.
      const freeInActiveGame = active
        ? getPlaces(
            matches.filter((m) => m.code === active.code),
            active.side,
          ).find((p) => getName(matches, p) === '') ?? null
        : null;
      const target =
        active && getName(matches, active) === '' ? active : freeInActiveGame;
      if (!target) {
        const fallbackPlace = active ?? places.at(-1) ?? null;
        const replacedName = fallbackPlace
          ? getName(matches, fallbackPlace) || 'den letzten Platz'
          : 'den letzten Platz';
        setNoPlaceHint(
          `„${name}“ ist noch nicht eingetragen, weil kein Platz frei ist. „Übernehmen“ ersetzt ${replacedName}.`,
        );
        fieldRef.current?.focus();
        return { ok: false };
      }
      const targetMatch = matches.find((m) => m.code === target.code);
      if (!targetMatch) return { ok: true };
      const currentNames = Array.from(
        { length: DISCIPLINE_META[target.code].playerSlots },
        (_, i) => targetMatch[playersKey(target.side)][i] ?? '',
      );
      if (currentNames.some((p) => sameText(p, name))) {
        updateQuery('');
        return { ok: true };
      }
      currentNames[target.slot] = name;
      updateQuery('');
      onChange(target.code, target.side, currentNames);
      const changed = matches.map((m) =>
        m.code === target.code ? { ...m, [playersKey(target.side)]: currentNames } : m,
      );
      setActive(findFreePlace(changed, places, target));
      return {
        ok: true,
        updated: { code: target.code, side: target.side, names: currentNames },
      };
    };
    return () => {
      commitRef.current = null;
    };
  });

  const showInput = active !== null || query !== '';

  return (
    <div className="names" data-compact={compact || undefined}>
      <div className="names__board" ref={boardRef}>
        {head}
        {stepTitle && (
          <h3 ref={stepTitleRef} tabIndex={-1} className="names__step-title t-h3">
            {stepTitle}
          </h3>
        )}
        {sides.map(({ side, title }) => (
          <section key={side} aria-label={title}>
            {title && (
              <h3 className="names__team" lang="de">
                {title}
              </h3>
            )}
            <Places
              matches={matches}
              side={side}
              active={active}
              fromGuest={side === bvmSide ? undefined : fromGuest}
              notes={side === bvmSide ? notes : opponentNotes}
              onChoose={choosePlace}
              onRepair={side === bvmSide ? onRepair : undefined}
            />
          </section>
        ))}
      </div>

      <div className="names__tray">
        <div className="names__tray-head">
          <p className="names__asked" aria-live="polite">
            {active
              ? `${DISCIPLINE_META[active.code].shortLabel}, ${getPlaceWord(active)}`
              : 'Alle Plätze sind besetzt'}
          </p>
          {active && getName(matches, active) && (
            <button type="button" className="t-link names__clear" onClick={clearPlace}>
              Platz leeren
            </button>
          )}
        </div>
        {showInput ? (
          <>
            <div className="names__input-row">
              <input
                ref={fieldRef}
                type="text"
                className="field__control names__field"
                aria-label={isBvmPlace ? 'Name suchen oder eintippen' : 'Name des Gegners'}
                placeholder={
                  isBvmPlace ? 'Name suchen' : 'Name des Gegners'
                }
                autoComplete="off"
                autoCapitalize="words"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                maxLength={60}
                value={query}
                onChange={(event) => updateQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  takeTyped();
                }}
              />
              <Button
                kind="line"
                className="names__apply"
                disabled={!typed}
                onClick={takeTyped}
              >
                Übernehmen
              </Button>
            </div>
            {noPlaceHint && (
              <p role="alert" className="names__alert">
                {noPlaceHint}
              </p>
            )}
            <div className="names__list" ref={listRef}>
              {isNewName && (
                <button type="button" className="pick name-plate" onClick={() => pick(typed)}>
                  <IconPlus />
                  <span className="pick__name">„{typed}“ eintragen</span>
                </button>
              )}
              {active &&
                groups.map((group) => (
                  <div key={group.title} role="group" aria-label={group.title}>
                    <p className="names__group">{group.title}</p>
                    <div className="pick-list">
                      {group.players.map((player) => {
                        const playsIn = games.get(player.name) ?? [];
                        return (
                          <NamePlate
                            key={`${player.from ?? ''}${player.name}`}
                            player={player}
                            games={playsIn}
                            isChosen={inGame.some((n) => sameText(n, player.name))}
                            isLate={!canStillPlay(active.code, playsIn)}
                            onPick={() => pick(player.name, active, true)}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              {!isBvmPlace && groups.length === 0 && !isNewName && (
                <p className="names__empty">
                  Tippe den ersten Namen ein. Danach reicht für dieselbe Person ein Tipp.
                </p>
              )}
              {active && isBvmPlace && pool.lower.length > 0 && typed === '' && (
                <Switch checked={showLower} onChange={setShowLower}>
                  Ersatz aus tieferen Mannschaften
                </Switch>
              )}
            </div>
          </>
        ) : (
          <p className="names__empty">Tippe auf einen Platz, um den Namen zu ändern.</p>
        )}
      </div>
    </div>
  );
}
