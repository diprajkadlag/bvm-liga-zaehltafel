import { useEffect, useRef, useState } from 'react';
import { Button, ExternalButton } from '../../design/Button';
import { IconCalendarAdd, IconCheck, IconCopy, IconPin } from '../../design/icons';
import { getHallName } from '../../design/tieView';
import { buildGoogleMapsUrl } from '../../domain/timezone';
import type { Hall } from '../../types/domain';
import { copyText } from '../../utils/shareLink';

/**
 * The hall and the way to it. Before a match this is the most important text on
 * the page (`main`), afterwards it stands at the end.
 */
export function MatchPlace({
  hall,
  main = false,
  onSaveCalendar,
}: {
  hall: Hall | undefined;
  main?: boolean;
  onSaveCalendar: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(0);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const copyAddress = async () => {
    if (!hall) return;
    const address = [hall.name, hall.street, `${hall.postalCode} ${hall.city}`.trim()]
      .filter(Boolean)
      .join(', ');
    if (!(await copyText(address, 'Adresse kopieren:'))) return;
    setCopied(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 2500);
  };

  return (
    <>
      <div>
        {hall ? (
          <>
            <p className="font-semibold">{getHallName(hall)}</p>
            <p className="t-quiet">
              {hall.street && (
                <>
                  <span>{hall.street},</span>{' '}
                </>
              )}
              <span className="inline-block">
                {hall.postalCode}&nbsp;{hall.city}
                {hall.courtCount !== undefined && ','}
              </span>
              {hall.courtCount !== undefined && (
                <>
                  {' '}
                  <span className="whitespace-nowrap">{hall.courtCount}&nbsp;Felder</span>
                </>
              )}
            </p>
            {hall.notes && <p className="t-small t-quiet mt-1">{hall.notes}</p>}
          </>
        ) : (
          <p className="t-quiet">Die Halle steht noch nicht fest.</p>
        )}
      </div>
      <div className="match-board__actions">
        {hall && (
          <ExternalButton
            href={buildGoogleMapsUrl(hall)}
            kind={main ? 'card' : 'line'}
            icon={<IconPin />}
          >
            Route
          </ExternalButton>
        )}
        <Button kind="line" icon={<IconCalendarAdd />} onClick={onSaveCalendar}>
          In den Kalender
        </Button>
        {hall && (
          <Button
            kind="line"
            icon={copied ? <IconCheck /> : <IconCopy />}
            onClick={() => void copyAddress()}
          >
            {copied ? 'Kopiert' : 'Adresse kopieren'}
          </Button>
        )}
      </div>
    </>
  );
}
