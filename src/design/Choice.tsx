import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface ChoiceProps<T extends string> {
  label: string;
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Up to six short words share one row on a phone */
  fit?: boolean;
  className?: string;
}

/** A long row starts with the chosen plate in view */
function useChosenInView(value: string): RefObject<HTMLDivElement | null> {
  const listRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    const plate = list?.querySelector<HTMLElement>(`[data-value="${value}"]`);
    if (!list || !plate) return;
    list.scrollLeft = plate.offsetLeft - (list.clientWidth - plate.offsetWidth) / 2;
  }, [value]);
  return listRef;
}

/**
 * Changes the view of a page. Each option is a plate in a deep slot, the chosen
 * plate is light. The arrow keys move between the plates.
 */
export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
  fit = false,
  className = '',
}: ChoiceProps<T>) {
  const listRef = useChosenInView(value);

  const handleKeyDown = (event: KeyboardEvent) => {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const index = options.findIndex((o) => o.value === value);
    const next = options[(index + step + options.length) % options.length];
    if (!next) return;
    onChange(next.value);
    listRef.current
      ?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)
      ?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      ref={listRef}
      onKeyDown={handleKeyDown}
      data-fit={fit || undefined}
      className={`tabs ${className}`}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            data-value={option.value}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className="tabs__item"
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Filters a list or sorts it. The same plates, but with toggle semantics. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  fit = false,
  className = '',
}: ChoiceProps<T>) {
  const listRef = useChosenInView(value);
  return (
    <div
      role="group"
      aria-label={label}
      ref={listRef}
      data-fit={fit || undefined}
      className={`tabs ${className}`}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-value={option.value}
          aria-pressed={option.value === value}
          className="tabs__item"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
