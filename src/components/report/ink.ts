import type { Signature } from '../../domain/signature';

/**
 * A line in ink. `points` has the form of the engine: [x0, y0, x1, y1, …], and
 * the height of the pad is 1. `widths` holds the width of the line at each point.
 */
export interface InkStroke {
  points: number[];
  widths: number[];
}

/**
 * A signature that also keeps its line widths, so the preview shows the same
 * ink as the pad. The PDF draws one width and does not read them.
 */
export interface InkSignature extends Signature {
  widths?: number[][];
}

/** Line widths, as a part of the pad height: a slow pen leaves more ink. */
const THIN = 0.0062;
const THICK = 0.0142;
/** Width where the pen touches the paper, and of signatures without widths */
export const START_WIDTH = 0.0108;
/** At this speed (pad heights per millisecond) the line is in the middle. */
const MIDDLE_SPEED = 0.0032;
/** Milliseconds that the ink needs to follow a new speed */
const FLOW_TIME = 45;
/** A single tap draws no line. It becomes a dot of this length. */
const DOT_LENGTH = 0.004;

/**
 * The width of the line at the next point. A pen with a pressure sensor decides
 * by `pressure` (0 to 1), a finger by its speed.
 */
export function nextWidth(
  lastWidth: number,
  distance: number,
  milliseconds: number,
  pressure?: number,
): number {
  const time = Math.max(milliseconds, 1);
  const share = pressure ?? 1 / (1 + distance / time / MIDDLE_SPEED);
  const target = THIN + (THICK - THIN) * share;
  return lastWidth + (target - lastWidth) * (1 - Math.exp(-time / FLOW_TIME));
}

/** One piece of a line: a quadratic curve with one width */
interface InkPiece {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x: number;
  y: number;
  width: number;
}

/** A line has one piece for each point after the first. A dot has one piece. */
export function countPieces(stroke: InkStroke): number {
  return stroke.points.length < 2 ? 0 : Math.max(1, stroke.points.length / 2 - 1);
}

/**
 * Piece number `i`, counted from 1. The points are control points, and the line
 * goes through the middle between two of them. This is the same curve that the
 * engine draws in the PDF (`strokeToSegments`). A piece changes no more as soon
 * as the point after the next one is there.
 */
function getPiece({ points, widths }: InkStroke, i: number): InkPiece {
  const x = (k: number) => points[2 * k]!;
  const y = (k: number) => points[2 * k + 1]!;
  const last = points.length / 2 - 1;
  const width = widths[Math.min(i, last)] ?? START_WIDTH;
  if (last === 0) {
    const [x0, y0] = [x(0), y(0)];
    return { x0, y0, cx: x0, cy: y0, x: x0 + DOT_LENGTH, y: y0, width: width * 1.35 };
  }
  const x0 = i === 1 ? x(0) : (x(i - 1) + x(i)) / 2;
  const y0 = i === 1 ? y(0) : (y(i - 1) + y(i)) / 2;
  if (i === last) {
    return { x0, y0, cx: (x0 + x(i)) / 2, cy: (y0 + y(i)) / 2, x: x(i), y: y(i), width };
  }
  return {
    x0,
    y0,
    cx: x(i),
    cy: y(i),
    x: (x(i) + x(i + 1)) / 2,
    y: (y(i) + y(i + 1)) / 2,
    width,
  };
}

/** Draws the pieces `from` to `to` of a line. `scale` = pixels per unit. */
export function drawInk(
  context: CanvasRenderingContext2D,
  stroke: InkStroke,
  scale: number,
  from = 1,
  to = countPieces(stroke),
): void {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (let i = from; i <= to; i++) {
    const p = getPiece(stroke, i);
    context.lineWidth = p.width * scale;
    context.beginPath();
    context.moveTo(p.x0 * scale, p.y0 * scale);
    context.quadraticCurveTo(p.cx * scale, p.cy * scale, p.x * scale, p.y * scale);
    context.stroke();
  }
}

/**
 * The same ink for an SVG picture. Pieces of almost the same width share one
 * path, so a signature needs about ten paths and not hundreds.
 */
export function inkToPaths(
  strokes: InkStroke[],
  scale: number,
  widthScale: number,
): { width: number; d: string }[] {
  const paths = new Map<number, string>();
  const n = (value: number) => (value * scale).toFixed(2);
  for (const stroke of strokes) {
    for (let i = 1; i <= countPieces(stroke); i++) {
      const p = getPiece(stroke, i);
      const width = Math.round(p.width * widthScale * 10) / 10;
      const d = `M${n(p.x0)} ${n(p.y0)}Q${n(p.cx)} ${n(p.cy)} ${n(p.x)} ${n(p.y)}`;
      paths.set(width, (paths.get(width) ?? '') + d);
    }
  }
  return [...paths].map(([width, d]) => ({ width, d }));
}

/** The lines of a stored signature. Older ones have no widths. */
export function getInk(signature: InkSignature): InkStroke[] {
  return signature.strokes.map((points, i) => {
    const widths = signature.widths?.[i];
    return {
      points,
      widths: widths?.length === points.length / 2 ? widths : [],
    };
  });
}
