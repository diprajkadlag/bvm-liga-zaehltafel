export type FeedbackCategory =
  | 'improvement'
  | 'bug'
  | 'suggestion'
  | 'praise';

export type FeedbackStatus = 'open' | 'done' | 'archived';

export interface FeedbackEntry {
  id: string;
  authorName: string;
  category: FeedbackCategory;
  area?: string;
  message: string;
  status: FeedbackStatus;
  createdAt: string;
  updatedAt?: string;
}

export type FeedbackSyncSource = 'live' | 'local' | 'rules_needed' | 'offline';

export interface FeedbackSyncMeta {
  source: FeedbackSyncSource;
  unsyncedIds: string[];
  lastError?: string;
}
