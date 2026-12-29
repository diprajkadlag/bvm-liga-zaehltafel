import { useState } from 'react';
import '../../design/captain.css';
import { Button, ExternalButton } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import { Field } from '../../design/Field';
import { IconCheck, IconCopy, IconLock, IconShare } from '../../design/icons';
import { buildGuestLineupUrl, buildWhatsAppShareUrl } from '../../domain/guestLineup';
import { formatGermanDate, formatGermanTimestamp } from '../../domain/timezone';
import type { GuestLineup, Tie } from '../../types/domain';
import { copyText } from '../../utils/shareLink';

interface OpponentLineupShareModalProps {
  tie: Tie;
  seasonId: string;
  token: string;
  /** The database does not know this link yet */
  isWaiting?: boolean;
  guestLineup: GuestLineup | null;
  onClearGuestLineup?: () => Promise<void>;
  onRevokeToken: () => Promise<void>;
  onClose: () => void;
}

/**
 * Dialog for sharing the opponent-only lineup link. Explains clearly what the
 * guest captain can and cannot change, and offers WhatsApp share, copy, clear
 * and revoke.
 */
export function OpponentLineupShareModal({
  tie,
  seasonId,
  token,
  isWaiting = false,
  guestLineup,
  onClearGuestLineup,
  onRevokeToken,
  onClose,
}: OpponentLineupShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const guestUrl = buildGuestLineupUrl(tie.id, seasonId, token);
  const whatsAppMsg = [
    `Hallo! Hier könnt ihr vorab eure Aufstellung für ${tie.homeTeamName} gegen ${tie.awayTeamName} (${formatGermanDate(tie.scheduledAt)}) eintragen.`,
    'Hinweis: Dieser Link erlaubt nur die Eingabe eurer Spielernamen — keine Spielstände.',
    guestUrl,
  ].join('\n\n');

  const handleCopy = async () => {
    if (!(await copyText(guestUrl, 'Gegner-Link kopieren:'))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  const handleClear = async () => {
    if (!onClearGuestLineup) return;
    setClearing(true);
    await onClearGuestLineup();
    setClearing(false);
  };

  const handleRevoke = async () => {
    setRevoking(true);
    await onRevokeToken();
    setRevoking(false);
    onClose();
  };

  const submittedCount = guestLineup
    ? Object.values(guestLineup.lineup).filter(
        (arr) => Array.isArray(arr) && arr.some((s) => s.trim().length > 0),
      ).length
    : 0;

  return (
    <Dialog open onClose={onClose} title="Link für den Gegner">
      <div className="guest-share">
        <p className="guest-share__sub" lang="de">
          {tie.opponentName}, {formatGermanDate(tie.scheduledAt)}
        </p>

        <div className="grid gap-3">
          <p className="guest-share__rule">
            <strong>Nur Aufstellung:</strong> {tie.opponentName} kann mit diesem Link
            nur seine eigenen Spielernamen eintragen. Spielstände und BVM-Spieler
            bleiben gesperrt.
          </p>

          <p className="guest-share__status" role="status">
            {isWaiting ? (
              <span>
                <strong>Link ist noch nicht aktiv.</strong> Er funktioniert, sobald
                dieses Handy senden kann (Internet und richtige Team-PIN nötig).
              </span>
            ) : submittedCount > 0 && guestLineup ? (
              <>
                <IconCheck />
                <span>
                  Aufstellung eingegangen: {submittedCount}{' '}
                  {submittedCount === 1 ? 'Spiel' : 'Spiele'}
                  {guestLineup.submittedBy ? `, ${guestLineup.submittedBy}` : ''},{' '}
                  {formatGermanTimestamp(guestLineup.updatedAt)}
                </span>
              </>
            ) : (
              <span>
                Der Link ist aktiv. {tie.opponentName} hat noch nichts eingetragen.
              </span>
            )}
          </p>

          <Field
            id="guest-lineup-url-box"
            label="Link für den Gegner"
            type="text"
            readOnly
            value={guestUrl}
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>

        <div className="grid gap-3">
          <div className="guest-share__actions">
            <ExternalButton
              kind="card"
              icon={<IconShare />}
              href={buildWhatsAppShareUrl(whatsAppMsg)}
            >
              Per WhatsApp senden
            </ExternalButton>

            <Button
              kind="line"
              icon={copied ? <IconCheck /> : <IconCopy />}
              onClick={() => void handleCopy()}
            >
              {copied ? 'Link kopiert' : 'Link kopieren'}
            </Button>
          </div>

          <div className="guest-share__danger">
            {submittedCount > 0 && onClearGuestLineup && (
              <Button
                kind="line"
                disabled={clearing}
                onClick={() => void handleClear()}
              >
                {clearing ? 'Wird geleert' : 'Namen des Gegners leeren'}
              </Button>
            )}

            <Button
              kind="line"
              icon={<IconLock />}
              disabled={revoking}
              onClick={() => void handleRevoke()}
            >
              {revoking ? 'Wird gesperrt' : 'Link sperren'}
            </Button>
            <p className="field__hint">
              Nach dem Sperren kann {tie.opponentName} nichts mehr ändern.
            </p>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
