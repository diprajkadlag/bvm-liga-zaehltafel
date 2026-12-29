import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../design/Button';
import { Field } from '../../design/Field';
import { IconCheck, IconPlus } from '../../design/icons';
import { Notice } from '../../design/Notice';
import { StatusTag } from '../../design/StatusTag';
import { submitGuestLineup } from '../../services/data/guestLineupService';
import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type GuestLineup,
  type Tie,
} from '../../types/domain';

interface OpponentLineupPanelProps {
  tie: Tie;
  seasonId: string;
  guestToken: string;
  isValidToken: boolean;
  existingGuestLineup: GuestLineup | null;
  disciplines: DisciplineMatch[];
  onSubmitted: (next: GuestLineup) => void;
}

/**
 * Form for the guest team to submit its own player names via `?guestLineup=…`.
 * Lives directly on the court floor with card-stock fields and tactile reuse buttons.
 */
export function OpponentLineupPanel({
  tie,
  seasonId,
  guestToken,
  isValidToken,
  existingGuestLineup,
  disciplines,
  onSubmitted,
}: OpponentLineupPanelProps) {
  const oppKey = tie.isHome ? 'awayPlayers' : 'homePlayers';
  const disciplineOrder = useMemo(
    () => getDisciplineOrderForTie(disciplines),
    [disciplines],
  );

  const [submittedBy, setSubmittedBy] = useState(
    existingGuestLineup?.submittedBy ?? '',
  );
  const [lineup, setLineup] = useState<Partial<Record<DisciplineCode, string[]>>>(() => {
    const init: Partial<Record<DisciplineCode, string[]>> = {};
    for (const code of disciplineOrder) {
      const meta = DISCIPLINE_META[code];
      const fromGuest = existingGuestLineup?.lineup[code];
      const fromDisc = disciplines.find((d) => d.code === code)?.[oppKey];
      init[code] = Array.from(
        { length: meta.playerSlots },
        (_, i) => fromGuest?.[i] ?? fromDisc?.[i] ?? '',
      );
    }
    return init;
  });
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Hydrate form inputs once async guest lineup or discipline data arrives
  useEffect(() => {
    if (dirtyRef.current) return;
    if (existingGuestLineup?.submittedBy) {
      setSubmittedBy(existingGuestLineup.submittedBy);
    }
    setLineup(() => {
      const next: Partial<Record<DisciplineCode, string[]>> = {};
      for (const code of disciplineOrder) {
        const meta = DISCIPLINE_META[code];
        const fromGuest = existingGuestLineup?.lineup[code];
        const fromDisc = disciplines.find((d) => d.code === code)?.[oppKey];
        next[code] = Array.from(
          { length: meta.playerSlots },
          (_, i) => fromGuest?.[i] ?? fromDisc?.[i] ?? '',
        );
      }
      return next;
    });
  }, [existingGuestLineup, disciplines, disciplineOrder, oppKey]);

  const reuseNames = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const code of disciplineOrder) {
      for (const raw of lineup[code] ?? []) {
        const n = raw.trim();
        if (!n || seen.has(n)) continue;
        seen.add(n);
        out.push(n);
      }
    }
    return out;
  }, [lineup, disciplineOrder]);

  if (!isValidToken) {
    return (
      <section className="court-section opponent-panel" aria-labelledby="guest-link-inactive">
        <Notice
          kind="error"
          title={
            <span id="guest-link-inactive">
              Dieser Gegner-Link ist nicht mehr aktiv
            </span>
          }
        >
          <p>
            Der BVM hat den Link gesperrt, oder er ist ungültig. Unten könnt ihr
            weiterhin den Live-Spielstand verfolgen.
          </p>
        </Notice>
      </section>
    );
  }

  const updateSlot = (code: DisciplineCode, slotIdx: number, val: string) => {
    dirtyRef.current = true;
    setLineup((prev) => {
      const next = [...(prev[code] ?? [])];
      next[slotIdx] = val;
      return { ...prev, [code]: next };
    });
  };

  const applyReuseChip = (code: DisciplineCode, name: string) => {
    dirtyRef.current = true;
    setLineup((prev) => {
      const next = [...(prev[code] ?? [])];
      if (next.includes(name)) return prev;
      const emptyIdx = next.findIndex((s) => !s.trim());
      if (emptyIdx !== -1) next[emptyIdx] = name;
      else next[next.length - 1] = name;
      return { ...prev, [code]: next };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const hasAny = disciplineOrder.some((code) =>
      (lineup[code] ?? []).some((n) => n.trim().length > 0),
    );
    if (!hasAny) {
      setNotice({
        type: 'err',
        text: 'Bitte mindestens einen Spielernamen eintragen.',
      });
      return;
    }

    setSaving(true);
    const payload: GuestLineup = {
      tieId: tie.id,
      season: tie.season,
      guestToken,
      lineup: Object.fromEntries(
        disciplineOrder.map((code) => [
          code,
          (lineup[code] ?? []).map((s) => s.trim().slice(0, 60)),
        ]),
      ),
      ...(submittedBy.trim() ? { submittedBy: submittedBy.trim().slice(0, 60) } : {}),
      updatedAt: new Date().toISOString(),
    };

    const res = await submitGuestLineup(seasonId, payload);
    setSaving(false);

    if (!res.ok) {
      setNotice({
        type: 'err',
        text: res.error ?? 'Aufstellung konnte nicht gespeichert werden.',
      });
      return;
    }

    dirtyRef.current = false;
    onSubmitted(payload);
    setNotice({
      type: 'ok',
      text:
        res.source === 'live'
          ? 'Vielen Dank! Eure Aufstellung ist jetzt live beim BVM sichtbar.'
          : 'Vielen Dank! Eure Aufstellung wurde gespeichert.',
    });
  };

  return (
    <section className="court-section opponent-panel" aria-labelledby="guest-lineup-title">
      <div className="opponent-panel__head">
        <div className="opponent-panel__scope">
          <StatusTag kind="win">Nur Aufstellung</StatusTag>
          <span className="t-small t-quiet">Spielstände trägt der BVM ein</span>
        </div>
        <h2 id="guest-lineup-title" className="t-h2" lang="de">
          Eure Aufstellung: {tie.opponentName}
        </h2>
        <p className="t-quiet">
          Tragt hier eure Spielerinnen und Spieler für die{' '}
          {disciplineOrder.length} Disziplinen ein.
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="opponent-panel__form">
        <Field
          id="guest-submitted-by"
          label="Dein Name (optional, z. B. Mannschaftsführer)"
          type="text"
          maxLength={60}
          value={submittedBy}
          onChange={(e) => {
            dirtyRef.current = true;
            setSubmittedBy(e.target.value);
          }}
          placeholder="z. B. Thomas Müller"
        />

        <div className="opponent-panel__games">
          {disciplineOrder.map((code) => {
            const meta = DISCIPLINE_META[code];
            const values = lineup[code] ?? [];
            const suggestions = reuseNames
              .filter((n) => !values.includes(n))
              .slice(0, 6);
            return (
              <div key={code} className="opponent-panel__game">
                <fieldset className="opponent-panel__fieldset">
                  <legend className="opponent-panel__legend">
                    <span className="opponent-panel__code">{meta.shortLabel}</span>
                    <span className="t-small t-quiet">{meta.fullLabel}</span>
                  </legend>

                  <div
                    className="opponent-panel__inputs"
                    data-slots={values.length}
                  >
                    {values.map((val, slotIdx) => (
                      <Field
                        key={`${code}-${slotIdx}`}
                        label={`${meta.shortLabel} Gegner Spieler ${slotIdx + 1}`}
                        hideLabel
                        type="text"
                        maxLength={60}
                        value={val}
                        onChange={(e) => updateSlot(code, slotIdx, e.target.value)}
                        placeholder={`Spieler/in ${slotIdx + 1}`}
                      />
                    ))}
                  </div>

                  {suggestions.length > 0 && (
                    <div className="opponent-panel__reuse">
                      {suggestions.map((name) => (
                        <button
                          key={`${code}-${name}`}
                          type="button"
                          className="opponent-panel__chip"
                          onClick={() => applyReuseChip(code, name)}
                        >
                          <IconPlus />
                          <span>{name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </fieldset>
              </div>
            );
          })}
        </div>

        <Button
          type="submit"
          kind="card"
          icon={<IconCheck />}
          disabled={saving}
          className="opponent-panel__submit"
        >
          {saving ? 'Wird gesendet …' : 'Aufstellung absenden'}
        </Button>

        {notice && (
          <div role="status">
            <Notice
              kind={notice.type === 'ok' ? 'ok' : 'error'}
              title={notice.text}
            />
          </div>
        )}
      </form>
    </section>
  );
}
