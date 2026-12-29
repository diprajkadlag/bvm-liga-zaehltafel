import type { DataAdapter } from '../../types/sync';
import {
  FirebaseFirestoreAdapter,
  getFirebaseEnvConfig,
} from './firebaseAdapter';
import { LocalStorageAdapter } from './localAdapter';

export function createDataAdapter(): DataAdapter {
  const firebaseConfig = getFirebaseEnvConfig();
  if (firebaseConfig) {
    return new FirebaseFirestoreAdapter(firebaseConfig);
  }
  return new LocalStorageAdapter();
}
