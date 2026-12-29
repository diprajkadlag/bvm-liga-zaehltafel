const HINT_ID = 'bvm-new-version-hint';

function createButton(
  label: string,
  className: string,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.className = `touch-manipulation min-h-[38px] shrink-0 rounded-lg px-3 text-xs font-bold ${className}`;
  button.addEventListener('click', onClick);
  return button;
}

/**
 * Small message above the bottom navigation. The person decides when to load
 * the new version, so nobody loses a half-typed text. It stays below an open
 * dialog (z-50).
 */
export function showNewVersionHint(): void {
  document.getElementById(HINT_ID)?.remove();

  const hint = document.createElement('div');
  hint.id = HINT_ID;
  hint.setAttribute('role', 'status');
  hint.className =
    'doc-print-hide fixed inset-x-3 bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-slate-200 bg-white py-2 pr-2 pl-4 shadow-lg md:bottom-6 dark:border-slate-700 dark:bg-[#111827]';

  const text = document.createElement('p');
  text.textContent = 'Neue Version verfügbar';
  text.className =
    'min-w-0 flex-1 text-xs font-semibold text-slate-900 dark:text-white';

  hint.append(
    text,
    createButton(
      'Später',
      'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
      () => hint.remove(),
    ),
    createButton(
      'Jetzt laden',
      'bg-bvm-crimson text-white hover:bg-bvm-crimson-hover',
      () => window.location.reload(),
    ),
  );
  document.body.append(hint);
}
