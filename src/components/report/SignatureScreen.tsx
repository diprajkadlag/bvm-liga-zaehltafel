import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../design/Button';
import {
  hasEnoughInk,
  PIXELS_PER_UNIT,
  signatureBounds,
} from '../../domain/signature';
import { useDialogA11y } from '../../design/useDialogA11y';
import {
  drawInk,
  nextWidth,
  START_WIDTH,
  type InkSignature,
  type InkStroke,
} from './ink';
import '../../design/report.css';

interface SignatureScreenProps {
  /** Who signs, e.g. "Mannschaftsführer Heimmannschaft" */
  role: string;
  teamName: string;
  /** The match and result that the captain confirms, shown in the bar above */
  result: ReactNode;
  /** Printed statement below the signing line */
  statement?: string;
  onCancel: () => void;
  onDone: (signature: InkSignature) => void;
}

/** A stroke of one finger currently on the glass */
interface ActiveStroke extends InkStroke {
  /** Time of the last point */
  time: number;
  /** Another finger came while this one was on the glass */
  isOvertaken: boolean;
}

/** Below this width (pixels) an upright screen is a phone in one hand. */
const PHONE_WIDTH = 640;
/** Points that are closer than this add nothing to the line. */
const MIN_STEP = 0.003;
/** A finger that moves less than this only holds the phone. */
const RESTING_SIZE = 0.05;
/** More pixels than this are not visible, but cost memory. */
const MAX_PIXEL_RATIO = 3;

function isResting({ points, isOvertaken }: ActiveStroke): boolean {
  const size = signatureBounds([points]);
  return (
    isOvertaken &&
    size !== null &&
    Math.max(size.width, size.height) < RESTING_SIZE
  );
}

/**
 * The part of the page that is on the screen. It is smaller than the window
 * while the page is enlarged, and the pad must fit into it: a finger on the
 * pad cannot move the page.
 */
const readViewport = () => {
  const view = window.visualViewport;
  return {
    left: view?.offsetLeft ?? 0,
    top: view?.offsetTop ?? 0,
    width: view?.width ?? window.innerWidth,
    height: view?.height ?? window.innerHeight,
    zoom: view?.scale ?? 1,
  };
};

function useViewport() {
  const [viewport, setViewport] = useState(readViewport);
  useEffect(() => {
    const update = () => setViewport(readViewport());
    const view = window.visualViewport;
    window.addEventListener('resize', update);
    view?.addEventListener('resize', update);
    view?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      view?.removeEventListener('resize', update);
      view?.removeEventListener('scroll', update);
    };
  }, []);
  return viewport;
}

/**
 * Android can hide the browser bars and turn the screen, even when the phone
 * is locked to the upright position. iPhones do not allow it. There, the
 * content is turned instead (see `turned` below).
 */
async function openLandscapeFullscreen(element: HTMLElement): Promise<void> {
  try {
    await element.requestFullscreen({ navigationUI: 'hide' });
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: 'landscape') => Promise<void>;
    };
    await orientation.lock?.('landscape');
  } catch {
    // Not supported: the screen works in its normal size as well
  }
}

/** Gives the canvas the size of the pad in real pixels and an empty surface. */
function prepareCanvas(
  canvas: HTMLCanvasElement | null,
  { width, height }: { width: number; height: number },
): CanvasRenderingContext2D | null {
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return null;
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.strokeStyle = getComputedStyle(canvas).color;
  return context;
}

/**
 * Full-screen pad on which a captain signs with a finger, a pen or a mouse. It
 * is a blank card of the Zähltafel, and its fold is the line to sign on.
 */
export function SignatureScreen({
  role,
  teamName,
  result,
  statement = 'Die Richtigkeit wird bescheinigt.',
  onCancel,
  onDone,
}: SignatureScreenProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const dryCanvasRef = useRef<HTMLCanvasElement>(null);
  const wetCanvasRef = useRef<HTMLCanvasElement>(null);
  const ink = useRef<{
    dry: CanvasRenderingContext2D | null;
    wet: CanvasRenderingContext2D | null;
  }>({ dry: null, wet: null });
  /** Strokes of all fingers that are on the glass now, by pointer ID. */
  const activeStrokes = useRef(new Map<number, ActiveStroke>());
  const usesPen = useRef(false);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [padSize, setPadSize] = useState({ width: 0, height: 0 });
  const viewport = useViewport();

  const cancel = () => {
    if (strokes.length > 0 && !window.confirm('Unterschrift verwerfen?')) return;
    onCancel();
  };
  useDialogA11y(true, screenRef, cancel);

  // Keep the background page still while signing
  useLayoutEffect(() => {
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prevOverflow;
    };
  }, []);

  // A signature needs width: on an upright phone the content lies on its side
  const turned =
    viewport.height > viewport.width &&
    viewport.width * viewport.zoom < PHONE_WIDTH;

  useEffect(() => {
    const element = screenRef.current;
    const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches;
    if (!element?.requestFullscreen || !isTouchDevice) return;
    void openLandscapeFullscreen(element);
    return () => {
      screen.orientation?.unlock?.();
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    const pad = padRef.current;
    if (!pad || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      setPadSize({ width, height });
    });
    observer.observe(pad);
    return () => observer.disconnect();
  }, []);

  // Pixels per unit. After a turn of the phone it shrinks until all ink fits.
  const lines = strokes.map((stroke) => stroke.points);
  const bounds = signatureBounds(lines);
  const scale =
    Math.min(
      PIXELS_PER_UNIT,
      bounds ? padSize.width / (bounds.x + bounds.width) : Infinity,
      bounds ? padSize.height / (bounds.y + bounds.height) : Infinity,
    ) || PIXELS_PER_UNIT;

  // Two sheets lie on each other. The lower one holds committed strokes. The
  // upper one holds all fingers currently touching the glass.
  useLayoutEffect(() => {
    ink.current = {
      dry: prepareCanvas(dryCanvasRef.current, padSize),
      wet: prepareCanvas(wetCanvasRef.current, padSize),
    };
  }, [padSize]);

  useLayoutEffect(() => {
    const { dry } = ink.current;
    if (!dry) return;
    dry.clearRect(0, 0, padSize.width, padSize.height);
    for (const stroke of strokes) drawInk(dry, stroke, scale);
  }, [strokes, scale, padSize]);

  /** Adds the place of the finger to the line, when it moved far enough */
  const addPoint = (event: PointerEvent, stroke: ActiveStroke) => {
    const box = padRef.current?.getBoundingClientRect();
    if (!box) return;
    const [left, top] = turned
      ? [event.clientY - box.top, box.right - event.clientX]
      : [event.clientX - box.left, event.clientY - box.top];
    // A finger can leave the pad in the middle of a stroke
    const toUnits = (pixels: number, limit: number) =>
      Math.round((Math.min(Math.max(pixels, 0), limit) / scale) * 1e4) / 1e4;
    const x = toUnits(left, padSize.width);
    const y = toUnits(top, padSize.height);
    const { points, widths } = stroke;
    const pressure =
      event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : undefined;
    if (points.length === 0) {
      points.push(x, y);
      widths.push(START_WIDTH);
    } else {
      const step = Math.hypot(x - points.at(-2)!, y - points.at(-1)!);
      if (step < MIN_STEP) return;
      const time = event.timeStamp - stroke.time;
      const width = nextWidth(widths.at(-1)!, step, time, pressure);
      points.push(x, y);
      widths.push(Math.round(width * 1e5) / 1e5);
    }
    stroke.time = event.timeStamp;
  };

  // React does not render while a finger moves: the line must not lag behind
  const drawActiveStrokes = () => {
    const { wet } = ink.current;
    if (!wet) return;
    wet.clearRect(0, 0, padSize.width, padSize.height);
    const visible = [...activeStrokes.current.values()].filter(
      (stroke) => !isResting(stroke),
    );
    for (const stroke of visible) drawInk(wet, stroke, scale);
    if (padRef.current) {
      if (strokes.length > 0 || visible.length > 0) {
        padRef.current.dataset.inUse = '';
      } else {
        delete padRef.current.dataset.inUse;
      }
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const active = activeStrokes.current;
    const isPen = event.pointerType === 'pen';
    // Next to a pen, everything else on the glass is the hand
    if (isPen && !usesPen.current) active.clear();
    usesPen.current ||= isPen;
    if (usesPen.current && !isPen) return;

    for (const stroke of active.values()) stroke.isOvertaken = true;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic pointer events may not support capture
    }
    const stroke: ActiveStroke = {
      points: [],
      widths: [],
      time: event.timeStamp,
      isOvertaken: false,
    };
    active.set(event.pointerId, stroke);
    addPoint(event.nativeEvent, stroke);
    drawActiveStrokes();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const stroke = activeStrokes.current.get(event.pointerId);
    if (!stroke) return;
    // Phones measure more often than they redraw: take all points in between
    const between = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const point of between.length > 0 ? between : [event.nativeEvent]) {
      addPoint(point, stroke);
    }
    drawActiveStrokes();
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const stroke = activeStrokes.current.get(event.pointerId);
    if (!stroke) return;
    activeStrokes.current.delete(event.pointerId);
    drawActiveStrokes();
    if (!isResting(stroke)) {
      setStrokes((all) => [...all, { points: stroke.points, widths: stroke.widths }]);
    }
  };

  // The phone takes a touch back when it was the ball of the hand
  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    activeStrokes.current.delete(event.pointerId);
    drawActiveStrokes();
  };

  const clear = () => {
    activeStrokes.current.clear();
    usesPen.current = false;
    ink.current.wet?.clearRect(0, 0, padSize.width, padSize.height);
    setStrokes([]);
    if (padRef.current) delete padRef.current.dataset.inUse;
  };

  return createPortal(
    <div
      ref={screenRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="signature-title"
      className="sign"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className="sign__content"
        style={{
          position: 'absolute',
          top: viewport.top,
          left: viewport.left + (turned ? viewport.width : 0),
          width: turned ? viewport.height : viewport.width,
          height: turned ? viewport.width : viewport.height,
          transform: turned ? 'rotate(90deg)' : undefined,
        }}
      >
        <div className="sign__bar">
          <Button kind="line" onClick={cancel}>
            Abbrechen
          </Button>
          <div className="sign__result" lang="de">
            {result}
          </div>
          <div className="sign__actions">
            <Button kind="line" disabled={strokes.length === 0} onClick={clear}>
              Löschen
            </Button>
            <Button
              disabled={!hasEnoughInk(lines)}
              onClick={() =>
                onDone({
                  strokes: lines,
                  widths: strokes.map((stroke) => stroke.widths),
                  signedAt: new Date().toISOString(),
                })
              }
            >
              Fertig
            </Button>
          </div>
        </div>

        <div className="sign__desk">
          <div
            ref={padRef}
            data-testid="signature-pad"
            data-in-use={strokes.length > 0 ? '' : undefined}
            className="sign-card sign__pad"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
          >
            <span className="sign__ring" aria-hidden="true" />
            <span className="sign__ring" aria-hidden="true" />
            <div className="sign__hint">
              <h2 id="signature-title" className="t-h2">
                Unterschrift {teamName}
              </h2>
              <p>Mit dem Finger auf der Linie unterschreiben</p>
            </div>
            <p className="sign__print">
              <span className="sign__print-who">
                {role}, {teamName}
              </span>
              <span>{statement}</span>
            </p>
            <canvas ref={dryCanvasRef} className="sign__ink" aria-hidden="true" />
            <canvas ref={wetCanvasRef} className="sign__ink" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
