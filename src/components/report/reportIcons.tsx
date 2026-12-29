import type { ReactNode } from 'react';

interface IconProps {
  className?: string;
}

function Icon({ className = '', children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`icon ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** Pen for signing on a line */
export function IconPen(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 20h16M5 15.5L15.5 5l3.5 3.5L8.5 19H5z" />
    </Icon>
  );
}

/** Delete a signature */
export function IconTrash(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
    </Icon>
  );
}

/** Reopen a feedback entry */
export function IconUndo(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 14L4 9l5-5M4 9h10a6 6 0 1 1 0 12h-3" />
    </Icon>
  );
}

/** Archive a feedback entry */
export function IconArchive(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4" />
    </Icon>
  );
}

/** Retry cloud sync */
export function IconRefresh(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />
    </Icon>
  );
}
