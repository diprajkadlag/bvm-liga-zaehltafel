/** What `public/sw.js` tells the open pages. */
export type WorkerMessage =
  /** A new version of the app is on the device. `files`: its built files. */
  | { type: 'NEW_VERSION'; files: string[] }
  /** The network was too slow or away, so the page got a stored data file. */
  | { type: 'STORED_DATA' };

/** Calls `listener` for each message. The returned function ends that. */
export function onWorkerMessage(
  listener: (message: WorkerMessage) => void,
): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined;
  const { serviceWorker } = navigator;
  const handleMessage = (event: MessageEvent<WorkerMessage>) => {
    listener(event.data);
  };
  serviceWorker.addEventListener('message', handleMessage);
  return () => {
    serviceWorker.removeEventListener('message', handleMessage);
  };
}
