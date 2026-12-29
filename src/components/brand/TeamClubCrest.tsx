import { useState } from 'react';
import { clubConfig } from '../../config/clubConfig';
import { getClubCrestSpec, isBvmClub } from '../../config/clubCrests';
import { assetUrl } from '../../utils/assetUrl';
import { ClubLogo } from './ClubLogo';

type CrestSize = 'xs' | 'sm' | 'md' | 'lg';

interface TeamClubCrestProps {
  teamName: string;
  size?: CrestSize;
  surface?: 'light' | 'dark' | 'auto';
  className?: string;
}

const SIZE_CLS: Record<CrestSize, string> = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-12 w-12 sm:h-14 sm:w-14',
};

const PAD_CLS: Record<CrestSize, string> = {
  xs: 'p-px',
  sm: 'p-0.5',
  md: 'p-[3px]',
  lg: 'p-1',
};

const CLUB_LOGO_SIZE: Record<CrestSize, 'sm' | 'md' | 'lg'> = {
  xs: 'sm',
  sm: 'sm',
  md: 'md',
  lg: 'lg',
};

/**
 * The crest of a club on a small white plate. BVM teams get the crest of
 * 1. BV Mülheim. Clubs without a picture get a drawn shield with their letters.
 */
export function TeamClubCrest({
  teamName,
  size = 'md',
  surface = 'auto',
  className = '',
}: TeamClubCrestProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (isBvmClub(teamName)) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-white ${PAD_CLS[size]} ${SIZE_CLS[size]} ${className}`}
      >
        <ClubLogo
          size={CLUB_LOGO_SIZE[size]}
          surface="light"
          className="h-full w-full"
        />
      </span>
    );
  }

  const spec = getClubCrestSpec(teamName);

  if (clubConfig.useOpponentOfficialLogos && spec.localLogoPath && !imgFailed) {
    const backdropCls = spec.logoBackdrop === 'dark' ? 'bg-black' : 'bg-white';

    return (
      <span
        title={spec.clubName}
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] ${PAD_CLS[size]} ${backdropCls} ${SIZE_CLS[size]} ${className}`}
      >
        <img
          src={assetUrl(spec.localLogoPath)}
          alt={`Vereinswappen ${spec.clubName}`}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  const clipId = `crest-${spec.slug}-${size}`;
  const shieldPath = 'M5 3 H27 V15 C27 22.2 21.6 26.8 16 29 C10.4 26.8 5 22.2 5 15 Z';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${SIZE_CLS[size]} ${className}`}
      title={spec.clubName}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        className="h-full w-full"
        focusable="false"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={shieldPath} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="32" height="32" fill={spec.primary} />
          {spec.pattern === 'split' && (
            <rect
              x="16"
              y="0"
              width="16"
              height="32"
              fill={spec.secondary}
              opacity="0.28"
            />
          )}
          {spec.pattern === 'sash' && (
            <path
              d="M0 24 L26 0 L32 6 L6 30 Z"
              fill={spec.secondary}
              opacity="0.32"
            />
          )}
          {spec.pattern === 'stripes' && (
            <>
              <rect x="9" y="0" width="3.5" height="32" fill={spec.secondary} opacity="0.28" />
              <rect x="19.5" y="0" width="3.5" height="32" fill={spec.secondary} opacity="0.28" />
            </>
          )}
          {spec.pattern === 'chevron' && (
            <path
              d="M4 22 L16 14 L28 22 L28 26 L16 18 L4 26 Z"
              fill={spec.secondary}
              opacity="0.45"
            />
          )}
          {spec.pattern === 'ring' && (
            <circle
              cx="16"
              cy="15"
              r="9.5"
              fill="none"
              stroke={spec.secondary}
              strokeWidth="1.8"
              opacity="0.55"
            />
          )}
        </g>

        <path
          d={shieldPath}
          fill="none"
          stroke={surface === 'light' ? '#00000033' : '#ffffff'}
          strokeWidth="1.5"
        />

        <text
          x="16"
          y="16.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill={spec.textOnPrimary}
          fontFamily="DINish, sans-serif"
          fontSize="11"
          fontWeight="900"
          letterSpacing="-0.3"
        >
          {spec.monogram}
        </text>
      </svg>
    </span>
  );
}
