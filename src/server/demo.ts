import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db } from 'mongodb';
import { getClient, getDb } from './mongo/client';
import { setDemoOpen } from '../data/demoFlag';

/**
 * The demo sandbox. While demo mode is on, participant data (participants, modules, contacts, photos, edit reasons
 * and their audit entries) is read from and written to `<MONGODB_DB>_demo` instead of the real database, and photo
 * files go to a separate folder. Accounts, sign-ins, settings and the real audit trail stay in the real database.
 * Turning demo mode off (or on again) empties the sandbox.
 */
export const SANDBOX_COLLECTIONS = new Set(['participants', 'crf_modules', 'participant_contacts', 'crf_images', 'module_edit_reasons']);

export const demoDbName = (real = process.env.MONGODB_DB ?? '') => `${real}_demo`;

export function getDemoDb(): Db {
  return getClient().db(demoDbName());
}

const g = globalThis as unknown as { __smarttbDemo?: { on: boolean; at: number } };
const state = (g.__smarttbDemo ??= { on: false, at: 0 });
const TTL_MS = 3000;

/** Whether demo mode is on (cached for a few seconds; the switch itself updates it at once). */
export async function demoActive(): Promise<boolean> {
  if (Date.now() - state.at < TTL_MS) return state.on;
  try {
    const doc = await getDb().collection('app_settings').findOne({ _id: 'site' as never }, { projection: { demo_on: 1 } });
    setDemoState(!!doc?.demo_on);
  } catch {
    state.at = Date.now() - TTL_MS + 500; // keep the last known value; try again shortly
  }
  return state.on;
}

export function setDemoState(on: boolean) {
  state.on = on;
  state.at = Date.now();
  setDemoOpen(on);
}

/** The demo photo folder, next to the real one. */
export const demoUploadDir = (real: string) => `${real.replace(/[\/]+$/, '')}-demo`;

/** Deletes everything entered in demo mode: the sandbox collections, their audit entries and the demo photos. */
export async function wipeDemo(realUploadDir: string): Promise<void> {
  const db = getDemoDb();
  for (const name of [...SANDBOX_COLLECTIONS, 'audit_log', 'locks']) await db.collection(name).deleteMany({});
  // Empty the folder but keep it (on the server it is a mount point the service may write to).
  const dir = demoUploadDir(realUploadDir);
  const entries = await readdir(dir).catch(() => [] as string[]);
  for (const e of entries) await rm(join(dir, e), { recursive: true, force: true });
}
