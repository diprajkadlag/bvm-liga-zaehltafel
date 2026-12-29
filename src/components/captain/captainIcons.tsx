/* Icons that only the captain needs, in the geometry of src/design/icons.tsx */

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

/** Left and right change places */
export const IconSwap = () => <Icon d="M7.5 4L3.5 8l4 4M3.5 8H17M16.5 12l4 4-4 4M20.5 16H7" />;

/** Back to the state before */
export const IconUndo = () => <Icon d="M8 4.5L3.5 9 8 13.5M4 9h10.5a5.5 5.5 0 0 1 0 11H8" />;

/** Load a backup file */
export const IconUpload = () => <Icon d="M12 15V4.5M8 8.5l4-4 4 4M5 20h14" />;

export const IconEye = () => (
  <Icon d="M2.5 12C5 7.8 8.2 5.8 12 5.8s7 2 9.5 6.2c-2.5 4.2-5.7 6.2-9.5 6.2S5 16.2 2.5 12zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z" />
);

export const IconEyeOff = () => (
  <Icon d="M2.5 12C5 7.8 8.2 5.8 12 5.8s7 2 9.5 6.2c-2.5 4.2-5.7 6.2-9.5 6.2S5 16.2 2.5 12zM4.5 20L19.5 4" />
);

/** One key of the pad: delete the last digit */
export const IconBackspace = () => <Icon d="M8.5 5.5H21v13H8.5L3 12zM12 9.5l5 5M17 9.5l-5 5" />;
