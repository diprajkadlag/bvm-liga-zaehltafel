/** Saves a file that the app created on the device of the user. */
export function downloadFile(file: Blob, filename: string): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Some phones read the file a moment after the click
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
