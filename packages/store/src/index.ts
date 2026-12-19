import { AppwriteStore } from './appwrite.js';
import { PgStore } from './pg.js';
import type { Store } from './types.js';

export * from './types.js';
export * from './pg.js';
export * from './appwrite.js';
export * from './storage.js';
export * from './net.js';

// Appwrite when APPWRITE_PROJECT_ID is set, otherwise Postgres from DATABASE_URL.
export function createStore(): Store {
  return process.env.APPWRITE_PROJECT_ID ? new AppwriteStore() : new PgStore();
}
