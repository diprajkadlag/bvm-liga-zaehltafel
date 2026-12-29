import { useRef, useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDialogA11y } from '../hooks/useDialogA11y';

const closed = vi.fn();

/** Like the dialogs of the app: each typed character gives the hook a new `onClose`. */
function NameDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [name, setName] = useState('');
  useDialogA11y(true, ref, () => {
    closed(name);
    onClose();
  });
  return (
    <div ref={ref} role="dialog" aria-label="Name">
      <button type="button" onClick={onClose}>
        Schließen
      </button>
      <input
        aria-label="Spieler"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="button">Speichern</button>
    </div>
  );
}

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Aufstellung
      </button>
      <a href="#/teams">Teams</a>
      {open && <NameDialog onClose={() => setOpen(false)} />}
    </>
  );
}

async function openDialog() {
  const user = userEvent.setup();
  render(<Page />);
  const opener = screen.getByRole('button', { name: 'Aufstellung' });
  await user.click(opener);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Schließen' })).toHaveFocus(),
  );
  return { user, opener };
}

beforeEach(() => {
  closed.mockClear();
  // jsdom has no layout, so without this each element counts as invisible
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this.parentElement;
    },
  );
});
afterEach(() => vi.restoreAllMocks());

describe('Focus and keys in a dialog', () => {
  it('keeps the focus in the input while the user types a full name', async () => {
    const { user } = await openDialog();
    const input = screen.getByLabelText('Spieler');
    await user.click(input);
    await user.keyboard('Lukas Weber');
    expect(input).toHaveValue('Lukas Weber');
    expect(input).toHaveFocus();
  });

  it('closes with Escape and knows the newest state of the dialog', async () => {
    const { user, opener } = await openDialog();
    await user.type(screen.getByLabelText('Spieler'), 'Weber');
    await user.keyboard('{Escape}');
    expect(closed).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledWith('Weber');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('keeps the Tab key inside the dialog, in both directions', async () => {
    const { user } = await openDialog();
    const first = screen.getByRole('button', { name: 'Schließen' });
    const last = screen.getByRole('button', { name: 'Speichern' });
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText('Spieler')).toHaveFocus();
  });

  it('closes only the newest of two dialogs with Escape', async () => {
    const user = userEvent.setup();
    const below = vi.fn();
    const onTop = vi.fn();
    const { rerender } = render(<NameDialog key="below" onClose={below} />);
    rerender(
      <>
        <NameDialog key="below" onClose={below} />
        <NameDialog key="top" onClose={onTop} />
      </>,
    );
    await user.keyboard('{Escape}');
    expect(onTop).toHaveBeenCalledOnce();
    expect(below).not.toHaveBeenCalled();
    rerender(<NameDialog key="below" onClose={below} />);
    await user.keyboard('{Escape}');
    expect(below).toHaveBeenCalledOnce();
  });

  it('does not react to keys after it is closed', async () => {
    const { user } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Schließen' }));
    await user.keyboard('{Escape}');
    expect(closed).not.toHaveBeenCalled();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Teams' })).toHaveFocus();
  });
});
