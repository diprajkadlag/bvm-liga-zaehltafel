import { useId } from 'react';

interface BvmCrestProps {
  className?: string;
}

/** Drawn shield with a shuttlecock: the replacement for the official crest. */
export function BvmCrest({ className = 'h-9 w-9' }: BvmCrestProps) {
  const uid = useId().replace(/:/g, '');
  const clipId = `bvm-shield-clip-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <path d="M32 3L55 10.5V29.5C55 44.8 44.8 55.9 32 61C19.2 55.9 9 44.8 9 29.5V10.5L32 3Z" />
        </clipPath>
      </defs>

      {/* Outer crisp shield */}
      <path
        d="M32 3L55 10.5V29.5C55 44.8 44.8 55.9 32 61C19.2 55.9 9 44.8 9 29.5V10.5L32 3Z"
        fill="#000000"
        stroke="#46504C"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Inner artwork */}
      <g clipPath={`url(#${clipId})`}>
        {/* Subtle top club-red chevron stripe */}
        <path d="M9 10.5L32 3L55 10.5V14.5L32 7L9 14.5V10.5Z" fill="#930404" />

        {/* Geometric shuttlecock mark (rotated dynamically) */}
        <g transform="translate(0, 1)">
          {/* Feathers */}
          <path
            d="M27.5 34.5L38 16.5M30.5 37L45.5 22.5M32.5 40.5L48 31.5"
            stroke="#F8FAFC"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          {/* BVM Signal Red feather binding arc */}
          <path
            d="M34.8 19.3Q41.4 23.4 45.6 29.8"
            stroke="#930404"
            strokeWidth="2.9"
            strokeLinecap="round"
          />
          {/* Smooth cork base */}
          <circle cx="25" cy="42.5" r="6.8" fill="#F8FAFC" />
          <path
            d="M25 35.7H31.8V42.5H25V35.7Z"
            fill="#F8FAFC"
          />
          {/* Inner red cork core */}
          <circle cx="25" cy="42.5" r="2.7" fill="#930404" />
        </g>
      </g>
    </svg>
  );
}
