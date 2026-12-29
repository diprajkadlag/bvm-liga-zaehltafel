import type { ReactNode } from 'react';
import type { ChoiceOption } from './Choice';

/**
 * A table like the slot board in a hall. The place is painted on the board, the
 * name plate slides in beside it. The rows use the classes `slot-board__place`,
 * `slot-board__name`, `slot-board__quiet` and `slot-board__main`. A row with
 * `data-bvm` is the crimson plate.
 */
export function SlotBoard({
  caption,
  wide = false,
  children,
}: {
  caption: string;
  /** The board fills the whole page on a desktop */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <table className="slot-board" data-wide={wide || undefined}>
      <caption className="visually-hidden">{caption}</caption>
      {children}
    </table>
  );
}

/**
 * The head of a column that shows different numbers. It is for narrow places,
 * where the board has room for one column of numbers only.
 */
export function SlotColumnSelect<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (ChoiceOption<T> & { label: string })[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <th scope="col">
      <select
        aria-label={label}
        className="slot-board__select"
        value={value}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.target.value);
          if (next) onChange(next.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </th>
  );
}

/**
 * A line with a word above the rows of a zone, for example "Aufstieg". Without
 * a word the line only ends the zone above.
 */
export function SlotZone({ columns, children }: { columns: number; children?: string }) {
  return (
    <tr className="slot-board__zone" data-end={!children || undefined}>
      <th colSpan={columns} scope={children ? 'colgroup' : undefined}>
        <span>{children}</span>
      </th>
    </tr>
  );
}
