import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';

interface FieldFrameProps {
  label: ReactNode;
  hint?: ReactNode;
  /** The label stays for screen readers only */
  hideLabel?: boolean;
  className?: string;
}

/** A text field on a light plate. The label is always above the plate. */
export function Field({
  label,
  hint,
  hideLabel = false,
  className = '',
  id,
  ...rest
}: FieldFrameProps & InputHTMLAttributes<HTMLInputElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={`field ${className}`}>
      <label
        htmlFor={fieldId}
        className={hideLabel ? 'visually-hidden' : 'field__label'}
      >
        {label}
      </label>
      <input
        id={fieldId}
        className="field__control"
        aria-describedby={hint ? `${fieldId}-hint` : undefined}
        {...rest}
      />
      {hint && (
        <p id={`${fieldId}-hint`} className="field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

/** A choice from a long list. The phone shows its own large list. */
export function SelectField({
  label,
  hint,
  hideLabel = false,
  className = '',
  id,
  children,
  ...rest
}: FieldFrameProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className={`field ${className}`}>
      <label
        htmlFor={fieldId}
        className={hideLabel ? 'visually-hidden' : 'field__label'}
      >
        {label}
      </label>
      <select
        id={fieldId}
        className="field__control"
        aria-describedby={hint ? `${fieldId}-hint` : undefined}
        {...rest}
      >
        {children}
      </select>
      {hint && (
        <p id={`${fieldId}-hint`} className="field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

/** On or off. The plate in the slot moves to the other side. */
export function Switch({
  checked,
  onChange,
  children,
  className = '',
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`switch ${className}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch__slot" aria-hidden="true" />
      <span>{children}</span>
    </button>
  );
}
