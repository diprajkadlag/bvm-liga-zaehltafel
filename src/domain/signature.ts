/**
 * A signature is stored as pen strokes, not as a picture. It stays sharp at
 * each size and needs only a few kilobytes.
 */
export interface Signature {
  /** Each stroke is [x0, y0, x1, y1, …]. The unit is `PIXELS_PER_UNIT`. */
  strokes: number[][];
  signedAt: string;
}

export interface SignatureBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PathSegment =
  | { type: 'move'; x: number; y: number }
  | { type: 'line'; x: number; y: number }
  | {
      type: 'curve';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    };

/**
 * The same movement of the hand gives the same numbers on each device. The
 * height of the pad was no good unit: on a tablet the signature became tiny.
 */
export const PIXELS_PER_UNIT = 300;

/** A single tap draws no line. It becomes a dot of this length. */
const DOT_LENGTH = 0.004;
/** Anything shorter than this is an accidental touch and no signature. */
const MIN_INK_LENGTH = 0.25;

export function signatureBounds(strokes: number[][]): SignatureBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes) {
    for (let i = 0; i + 1 < stroke.length; i += 2) {
      minX = Math.min(minX, stroke[i]!);
      maxX = Math.max(maxX, stroke[i]!);
      minY = Math.min(minY, stroke[i + 1]!);
      maxY = Math.max(maxY, stroke[i + 1]!);
    }
  }
  if (minX === Infinity) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function hasEnoughInk(strokes: number[][]): boolean {
  let length = 0;
  for (const stroke of strokes) {
    for (let i = 2; i + 1 < stroke.length; i += 2) {
      length += Math.hypot(
        stroke[i]! - stroke[i - 2]!,
        stroke[i + 1]! - stroke[i - 1]!,
      );
    }
  }
  return length >= MIN_INK_LENGTH;
}

/**
 * Turns the touch points of one stroke into a smooth line: the points become
 * control points, and the line goes through the middle between two of them.
 */
export function strokeToSegments(stroke: number[]): PathSegment[] {
  if (stroke.length < 2) return [];
  const [x0, y0] = stroke as [number, number];
  const segments: PathSegment[] = [{ type: 'move', x: x0, y: y0 }];
  if (stroke.length < 4) {
    segments.push({ type: 'line', x: x0 + DOT_LENGTH, y: y0 });
    return segments;
  }

  let fromX = x0;
  let fromY = y0;
  for (let i = 2; i + 3 < stroke.length; i += 2) {
    const cx = stroke[i]!;
    const cy = stroke[i + 1]!;
    const toX = (cx + stroke[i + 2]!) / 2;
    const toY = (cy + stroke[i + 3]!) / 2;
    segments.push({
      type: 'curve',
      x1: fromX + (2 / 3) * (cx - fromX),
      y1: fromY + (2 / 3) * (cy - fromY),
      x2: toX + (2 / 3) * (cx - toX),
      y2: toY + (2 / 3) * (cy - toY),
      x: toX,
      y: toY,
    });
    fromX = toX;
    fromY = toY;
  }
  segments.push({
    type: 'line',
    x: stroke[stroke.length - 2]!,
    y: stroke[stroke.length - 1]!,
  });
  return segments;
}

/** `d` attribute of an SVG path, for the preview on the page. */
export function signatureToSvgPath(strokes: number[][], scale = 100): string {
  const n = (value: number) => (value * scale).toFixed(1);
  return strokes
    .flatMap(strokeToSegments)
    .map((s) => {
      if (s.type === 'move') return `M${n(s.x)} ${n(s.y)}`;
      if (s.type === 'line') return `L${n(s.x)} ${n(s.y)}`;
      return `C${n(s.x1)} ${n(s.y1)} ${n(s.x2)} ${n(s.y2)} ${n(s.x)} ${n(s.y)}`;
    })
    .join('');
}
