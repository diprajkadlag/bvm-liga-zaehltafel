import { useState } from 'react';
import { clubConfig, getClubLogoUrl } from '../../config/clubConfig';
import { BvmCrest } from './BvmCrest';

export type ClubLogoSize = 'sm' | 'md' | 'lg';
export type ClubLogoSurface = 'auto' | 'dark' | 'light';

interface ClubLogoProps {
  size?: ClubLogoSize;
  surface?: ClubLogoSurface;
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<ClubLogoSize, string> = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
};

// The crest is black, so it always stands on a small white plate
const SURFACE_CLASSES: Record<ClubLogoSurface, string> = {
  dark: 'rounded-[3px] bg-white p-[3px]',
  auto: 'rounded-[3px] bg-white p-[3px]',
  light: 'rounded-[3px] bg-white p-px',
};

/**
 * The official crest of 1. BV Mülheim on a white plate. Falls back to the drawn
 * `<BvmCrest />` when the picture is switched off or does not load.
 */
export function ClubLogo({
  size = 'md',
  surface = 'auto',
  className,
  alt = clubConfig.clubName,
}: ClubLogoProps) {
  const [imgError, setImgError] = useState(false);
  const dimensionClass = className ?? SIZE_CLASSES[size];

  if (!clubConfig.useOfficialLogo || imgError) {
    return <BvmCrest className={dimensionClass} />;
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${SURFACE_CLASSES[surface]} ${dimensionClass}`}
    >
      <img
        src={getClubLogoUrl()}
        alt={alt}
        width={512}
        height={512}
        decoding="async"
        onError={() => setImgError(true)}
        className="h-full w-full object-contain"
      />
    </span>
  );
}
