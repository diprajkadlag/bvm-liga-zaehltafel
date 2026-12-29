import { describe, expect, it } from 'vitest';
import {
  hasEnoughInk,
  signatureBounds,
  signatureToSvgPath,
  strokeToSegments,
} from '../domain/signature';

describe('Signature strokes', () => {
  it('knows the box around all strokes', () => {
    expect(
      signatureBounds([
        [0.2, 0.5, 0.6, 0.1],
        [0.4, 0.9],
      ]),
    ).toEqual({ x: 0.2, y: 0.1, width: expect.closeTo(0.4), height: 0.8 });
    expect(signatureBounds([])).toBeNull();
    expect(signatureBounds([[]])).toBeNull();
  });

  it('takes an accidental tap not for a signature', () => {
    expect(hasEnoughInk([])).toBe(false);
    expect(hasEnoughInk([[0.5, 0.5]])).toBe(false);
    expect(hasEnoughInk([[0.5, 0.5, 0.52, 0.5]])).toBe(false);
    expect(hasEnoughInk([[0.1, 0.5, 0.3, 0.5], [0.4, 0.5, 0.5, 0.5]])).toBe(true);
  });

  it('starts and ends a stroke exactly at the finger', () => {
    const segments = strokeToSegments([0, 0, 1, 1, 2, 0, 3, 1]);
    expect(segments[0]).toEqual({ type: 'move', x: 0, y: 0 });
    expect(segments.at(-1)).toEqual({ type: 'line', x: 3, y: 1 });
    expect(segments.filter((s) => s.type === 'curve')).toHaveLength(2);
  });

  it('draws a single tap as a dot', () => {
    expect(strokeToSegments([0.5, 0.5])).toHaveLength(2);
    expect(strokeToSegments([])).toEqual([]);
  });

  it('becomes an SVG path', () => {
    expect(signatureToSvgPath([[0.1, 0.2, 0.3, 0.4]])).toBe(
      'M10.0 20.0L30.0 40.0',
    );
  });
});
