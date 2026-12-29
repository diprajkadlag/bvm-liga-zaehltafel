export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'manual';

/**
 * Copies a text. Returns `false` when the browser blocks it: then the user sees
 * the text in a small window and copies it by hand.
 */
export async function copyText(text: string, label: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt(label, text);
    return false;
  }
}

/**
 * Opens the share dialog of the device, or copies the link when there is no
 * such dialog. When the user closes the dialog, nothing is copied.
 */
export async function shareOrCopyLink(
  title: string,
  url: string,
): Promise<ShareResult> {
  if (navigator.share) {
    try {
      // Messengers ignore the title: without the text, only the address arrives
      await navigator.share({ title, text: title, url });
      return 'shared';
    } catch (err) {
      const reason = (err as { name?: string } | null)?.name ?? '';
      // "InvalidStateError": a second tap while the share dialog is still open
      if (['AbortError', 'InvalidStateError'].includes(reason)) {
        return 'cancelled';
      }
      // Sharing is blocked on this device: copy the link instead
    }
  }
  return (await copyText(url, 'Live-Link kopieren:')) ? 'copied' : 'manual';
}
