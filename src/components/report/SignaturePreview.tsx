import { signatureBounds } from '../../domain/signature';
import { getInk, inkToPaths, type InkSignature } from './ink';

const SCALE = 100;
const MARGIN = 6;

/**
 * Renders a stored signature with the same variable-width ink as the signing
 * pad. Older signatures without stored widths fall back to a clean uniform pen.
 */
export function SignaturePreview({
  signature,
  label,
}: {
  signature: InkSignature;
  label: string;
}) {
  const bounds = signatureBounds(signature.strokes);
  if (!bounds) return null;

  const width = Math.max(bounds.width, 0.25);
  const height = Math.max(bounds.height, 0.2);
  const padX = (width - bounds.width) / 2;
  const padY = (height - bounds.height) / 2;
  const viewBox = [
    (bounds.x - padX) * SCALE - MARGIN,
    (bounds.y - padY) * SCALE - MARGIN,
    width * SCALE + 2 * MARGIN,
    height * SCALE + 2 * MARGIN,
  ].join(' ');

  // Keep strokes clearly legible at 56 px preview height regardless of signature scale
  const widthScale = SCALE * Math.max(height, width / 3.8) * 3.1;
  const paths = inkToPaths(getInk(signature), SCALE, widthScale);

  return (
    <svg
      viewBox={viewBox}
      role="img"
      aria-label={label}
      className="report-sig__svg"
    >
      {paths.map(({ width: strokeWidth, d }, index) => (
        <path
          key={index}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth={Math.max(strokeWidth, 1.4)}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
