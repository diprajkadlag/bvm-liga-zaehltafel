import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareOrCopyLink } from '../utils/shareLink';

const TITLE = '1. BV Mülheim 7 – Tbd. Osterfeld 2';
const URL = 'https://example.org/#/match/1';

function stubDevice({
  share,
  writeText,
}: {
  share?: () => Promise<void>;
  writeText: () => Promise<void>;
}) {
  const device = {
    share: share && vi.fn(share),
    clipboard: { writeText: vi.fn(writeText) },
  };
  vi.stubGlobal('navigator', device);
  const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
  return { ...device, prompt };
}

const works = async () => undefined;
const failsWith = (name: string) => async () => {
  throw new DOMException('Test', name);
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Share a live link', () => {
  it('uses the share dialog of the device and copies nothing', async () => {
    const device = stubDevice({ share: works, writeText: works });
    await expect(shareOrCopyLink(TITLE, URL)).resolves.toBe('shared');
    expect(device.share).toHaveBeenCalledWith({
      title: TITLE,
      text: TITLE,
      url: URL,
    });
    expect(device.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('copies nothing when the user closes the share dialog', async () => {
    const device = stubDevice({
      share: failsWith('AbortError'),
      writeText: works,
    });
    await expect(shareOrCopyLink(TITLE, URL)).resolves.toBe('cancelled');
    expect(device.clipboard.writeText).not.toHaveBeenCalled();
    expect(device.prompt).not.toHaveBeenCalled();
  });

  it('copies the link when sharing is blocked or not available', async () => {
    const blocked = stubDevice({
      share: failsWith('NotAllowedError'),
      writeText: works,
    });
    await expect(shareOrCopyLink(TITLE, URL)).resolves.toBe('copied');
    expect(blocked.clipboard.writeText).toHaveBeenCalledWith(URL);

    const desktop = stubDevice({ writeText: works });
    await expect(shareOrCopyLink(TITLE, URL)).resolves.toBe('copied');
    expect(desktop.clipboard.writeText).toHaveBeenCalledWith(URL);
  });

  it('shows the link to copy by hand when the clipboard is blocked too', async () => {
    const device = stubDevice({ writeText: failsWith('NotAllowedError') });
    await expect(shareOrCopyLink(TITLE, URL)).resolves.toBe('manual');
    expect(device.prompt).toHaveBeenCalledWith('Live-Link kopieren:', URL);
  });

  it('shows the link to copy by hand in an old browser without clipboard', async () => {
    vi.stubGlobal('navigator', {});
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    await expect(shareOrCopyLink(TITLE, URL)).resolves.toBe('manual');
    expect(prompt).toHaveBeenCalledOnce();
  });
});
