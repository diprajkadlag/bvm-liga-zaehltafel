import type { ReactNode } from 'react';

/**
 * Own icons in the geometry of the design: a 24 px field, lines of 2 px,
 * square ends. They stand next to a word or in a button with a label.
 */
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

/** Three name plates in their slots */
export function IconTeams(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 5h18v3H3zM3 11h18v3H3zM3 17h18v3H3z" />
      <path d="M3 12.5h18" strokeWidth="3" strokeLinecap="butt" />
    </Icon>
  );
}

/** Two number cards */
export function IconLive(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 5h7v14H3zM14 5h7v14h-7zM3 12h7M14 12h7" />
    </Icon>
  );
}

/** One day card on its rings */
export function IconSchedule(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 6h16v14H4zM4 13h16M8.5 3v4M15.5 3v4" />
    </Icon>
  );
}

export function IconFeedback(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 4h18v12h-9l-5 4.5V16H3zM8 8.5h8M8 11.5h5" />
    </Icon>
  );
}

export function IconLock(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 11h14v9H5zM8 11V7.5a4 4 0 0 1 8 0V11M12 14.5v2" />
    </Icon>
  );
}

export function IconUnlock(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 11h14v9H5zM8 11V7.5a4 4 0 0 1 7.6-1.7M12 14.5v2" />
    </Icon>
  );
}

export function IconSun(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
    </Icon>
  );
}

export function IconMoon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z" />
    </Icon>
  );
}

export function IconPin(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2" />
    </Icon>
  );
}

export function IconCalendarAdd(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20 12V6H4v14h8M4 11h16M8.5 3v4M15.5 3v4M18 15v6M15 18h6" />
    </Icon>
  );
}

export function IconShare(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 14V3.5M8 7l4-4 4 4M5 11v9h14v-9" />
    </Icon>
  );
}

export function IconExternal(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M11 5H5v14h14v-6M14 4h6v6M20 4l-9 9" />
    </Icon>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 8h12v12H8zM16 8V4H4v12h4" />
    </Icon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4v10.5M8 11l4 4 4-4M5 20h14" />
    </Icon>
  );
}

export function IconClose(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Icon>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 12.5l5 5L19.5 7" />
    </Icon>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  );
}

export function IconMinus(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12h14" />
    </Icon>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 9l6 6 6-6" />
    </Icon>
  );
}

export function IconAlert(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4L2.5 20h19zM12 10v4.5M12 17v.4" />
    </Icon>
  );
}

export function IconSort(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 6h16M4 12h11M4 18h6" />
    </Icon>
  );
}

/** Marks "my team": a small flag */
export function IconFlag(props: IconProps & { filled?: boolean }) {
  const { filled, ...rest } = props;
  return (
    <Icon {...rest}>
      <path d="M5.5 21V4" />
      <path d="M5.5 4.5h13l-3 4 3 4h-13z" fill={filled ? 'currentColor' : 'none'} />
    </Icon>
  );
}
