import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import '../../design/captain.css';
import { Button } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import { Switch } from '../../design/Field';
import { IconAlert } from '../../design/icons';
import { NumberCard } from '../../design/NumberCard';
import { IconBackspace, IconEye, IconEyeOff } from './captainIcons';
import { buzz } from './useStage';

const MIN_PIN_LENGTH = 4;
const MAX_CARD_SLOTS = 8;
const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15_000;
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/**
 * Captain PIN dialog in the Zähltafel design: when the club uses numeric PINs
 * each digit turns a card with a large thumb-friendly keypad; when letters are
 * allowed or the PIN is longer than 8 characters it accepts full text input.
 */
export function CaptainPinModal() {
  const { isPinModalOpen, closePinModal, unlockWithPin } = useCaptainAuth();
  const { clubConfig } = useLeagueData();
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  const digitsOnly = clubConfig?.pinAuth.digitsOnly ?? false;
  const remainingSec = lockedUntil > nowMs ? Math.ceil((lockedUntil - nowMs) / 1000) : 0;

  useEffect(() => {
    if (!isPinModalOpen) return;
    setPin('');
    setShowPin(false);
    setRememberDevice(false);
    setError(null);
    setNowMs(Date.now());
    const timer = window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isPinModalOpen]);

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockedUntil) {
        setLockedUntil(0);
        setError(null);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [lockedUntil]);

  const updatePin = (next: string) => {
    setPin(next);
    if (error && remainingSec === 0) setError(null);
  };

  const appendDigit = (digit: string) => {
    if (remainingSec > 0 || submitting || pin.length >= MAX_CARD_SLOTS) return;
    buzz(10);
    updatePin(`${pin}${digit}`);
  };

  const deleteDigit = () => {
    if (remainingSec > 0 || submitting || pin.length === 0) return;
    buzz(10);
    updatePin(pin.slice(0, -1));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const current = Date.now();
    setNowMs(current);
    if (lockedUntil > current) {
      const waitSec = Math.ceil((lockedUntil - current) / 1000);
      setError(`Zu viele Fehlversuche. Bitte noch ${waitSec} Sekunden warten.`);
      return;
    }
    if (pin.trim().length < MIN_PIN_LENGTH) {
      setError('Bitte mindestens 4 Zeichen eingeben.');
      inputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    const ok = await unlockWithPin(pin, rememberDevice);
    setSubmitting(false);
    if (!ok) {
      buzz([30, 50, 30]);
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);
      if (nextAttempts >= MAX_ATTEMPTS) {
        const until = Date.now() + LOCK_DURATION_MS;
        setLockedUntil(until);
        setNowMs(Date.now());
        setError('Zu viele Fehlversuche. Bitte 15 Sekunden warten.');
      } else {
        setError('PIN stimmt nicht. Bitte erneut versuchen.');
      }
      setPin('');
      inputRef.current?.focus();
    } else {
      setFailedAttempts(0);
      setLockedUntil(0);
    }
  };

  const useCardSlots = digitsOnly && pin.length <= MAX_CARD_SLOTS;
  const slotCount = Math.max(MIN_PIN_LENGTH, Math.min(MAX_CARD_SLOTS, pin.length));
  const alertText =
    remainingSec > 0
      ? `Zu viele Fehlversuche. Bitte noch ${remainingSec} ${remainingSec === 1 ? 'Sekunde' : 'Sekunden'} warten.`
      : error;

  return (
    <Dialog open={isPinModalOpen} onClose={closePinModal} title="Kapitän-Modus">
      <form onSubmit={(e) => void handleSubmit(e)} className="pin-form">
        <div className="pin-form__top">
          <p className="pin-form__intro">
            Gib die Team-PIN ein, um Aufstellung und Ergebnisse einzutragen.
          </p>

          <div className="pin-form__field">
            <div className="pin-form__label-row">
              <label htmlFor="captain-pin-input" className="field__label">
                Team-PIN
              </label>
              <button
                type="button"
                className="pin-form__show"
                aria-pressed={showPin}
                aria-label={showPin ? 'PIN verbergen' : 'PIN anzeigen'}
                onClick={() => setShowPin((prev) => !prev)}
              >
                {showPin ? <IconEyeOff /> : <IconEye />}
                <span>{showPin ? 'Verbergen' : 'Anzeigen'}</span>
              </button>
            </div>

            {useCardSlots ? (
              <div className="pin-form__cards-wrap">
                <div className="pin-cards">
                  {Array.from({ length: slotCount }, (_, i) => {
                    const ch = pin[i];
                    const face = ch === undefined ? null : showPin ? ch : '•';
                    return (
                      <NumberCard
                        key={i}
                        value={face}
                        tone="stock"
                        faded={ch === undefined}
                      />
                    );
                  })}
                  <input
                    ref={inputRef}
                    id="captain-pin-input"
                    className="pin-cards__input"
                    type={showPin ? 'text' : 'password'}
                    inputMode={digitsOnly ? 'numeric' : 'text'}
                    autoComplete="one-time-code"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-label="Team-PIN"
                    aria-invalid={alertText !== null}
                    aria-describedby={alertText ? 'captain-pin-error' : undefined}
                    disabled={remainingSec > 0 || submitting}
                    value={pin}
                    onChange={(e) => updatePin(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <input
                ref={inputRef}
                id="captain-pin-input"
                className="field__control pin-form__text-input"
                type={showPin ? 'text' : 'password'}
                inputMode={digitsOnly ? 'numeric' : 'text'}
                autoComplete="one-time-code"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="••••"
                aria-invalid={alertText !== null}
                aria-describedby={alertText ? 'captain-pin-error' : undefined}
                disabled={remainingSec > 0 || submitting}
                value={pin}
                onChange={(e) => updatePin(e.target.value)}
              />
            )}
          </div>

          {alertText && (
            <div id="captain-pin-error" role="alert" className="pin-form__error">
              <IconAlert />
              <span>{alertText}</span>
            </div>
          )}
        </div>

        {digitsOnly && (
          <div className="pin-pad" role="group" aria-label="Ziffernblock">
            {DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                className="pin-pad__key"
                disabled={remainingSec > 0 || submitting || pin.length >= MAX_CARD_SLOTS}
                onClick={() => appendDigit(digit)}
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              className="pin-pad__key"
              data-kind="action"
              disabled={remainingSec > 0 || submitting || pin.length === 0}
              onClick={() => updatePin('')}
            >
              Leeren
            </button>
            <button
              type="button"
              className="pin-pad__key"
              disabled={remainingSec > 0 || submitting || pin.length >= MAX_CARD_SLOTS}
              onClick={() => appendDigit('0')}
            >
              0
            </button>
            <button
              type="button"
              className="pin-pad__key"
              data-kind="action"
              aria-label="Letzte Ziffer löschen"
              disabled={remainingSec > 0 || submitting || pin.length === 0}
              onClick={deleteDigit}
            >
              <IconBackspace />
            </button>
          </div>
        )}

        <div className="pin-form__bottom">
          <Switch checked={rememberDevice} onChange={setRememberDevice}>
            Auf diesem Gerät merken
          </Switch>

          <Button
            type="submit"
            className="pin-form__submit"
            disabled={submitting || remainingSec > 0}
          >
            {submitting
              ? 'Prüfe PIN'
              : remainingSec > 0
                ? `Warte ${remainingSec} s`
                : 'Entsperren'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
