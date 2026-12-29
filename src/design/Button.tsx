import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

/** `card`: the main action. `line`: every other action. `bvm`: saves a result. */
export type ButtonKind = 'card' | 'line' | 'bvm';

interface Common {
  kind?: ButtonKind;
  icon?: ReactNode;
  children: ReactNode;
}

/** A thick card with a hard edge. It goes down when a finger presses it. */
export function Button({
  kind = 'card',
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={`btn ${className}`} data-kind={kind} {...rest}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

/** Looks like a button, opens a page of the app. */
export function LinkButton({
  kind = 'card',
  icon,
  children,
  className = '',
  ...rest
}: Common & LinkProps) {
  return (
    <Link className={`btn ${className}`} data-kind={kind} {...rest}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}

/** Looks like a button, opens another website in a new window. */
export function ExternalButton({
  kind = 'line',
  icon,
  children,
  className = '',
  ...rest
}: Common & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      className={`btn ${className}`}
      data-kind={kind}
      target="_blank"
      rel="noopener noreferrer"
      {...rest}
    >
      {icon}
      <span>{children}</span>
    </a>
  );
}

/** Only an icon: the label is for screen readers and for the tooltip. */
export function IconButton({
  label,
  icon,
  className = '',
  type = 'button',
  ...rest
}: { label: string; icon: ReactNode } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
>) {
  return (
    <button
      type={type}
      className={`icon-btn ${className}`}
      aria-label={label}
      title={label}
      {...rest}
    >
      {icon}
    </button>
  );
}
