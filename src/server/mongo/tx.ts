import { publishCommitted, type PendingEvent } from '../live';
import { ObjectId, type ClientSession, type Db, type Document, type Filter, type FindOptions, type UpdateFilter } from 'mongodb';
import { auditKey, diffForAudit, type AuditChange } from './audit';
import { getClient, getDb } from './client';
import { SANDBOX_COLLECTIONS, demoActive, getDemoDb } from '../demo';
import { AUDIT_COLLECTION, LOCKS_COLLECTION, specOf } from './schema';

type Doc = Document;

export interface TxContext {
  /** Who is acting, recorded on every audit entry. */
  userId?: string | null;
  /** Why (for staff changes, a typed reason), recorded on every audit entry. */
  reason?: string | null;
}

/**
 * The one way the app changes data. Everything inside `withTransaction` happens together or not at all, and every
 * change to an audited collection writes its audit entry in the same transaction, so a change without a record
 * cannot happen. (The app's database login cannot change or delete audit entries afterwards.)
 */
export class Tx {
  /** Changes to announce on the live channel once the transaction commits (see server/live.ts). */
  readonly events: PendingEvent[] = [];

  constructor(
    readonly session: ClientSession,
    readonly db: Db,
    public actor: string | null,
    public reason: string | null,
    /** Demo mode: participant data goes to the demo sandbox (server/demo.ts). Fixed for the whole transaction. */
    readonly demoDb: Db | null = null,
  ) {}

  /** The collection to use: participant data comes from the sandbox in demo mode, everything else is always real. */
  private col(name: string) {
    return (this.demoDb && SANDBOX_COLLECTIONS.has(name) ? this.demoDb : this.db).collection(name);
  }

  /** True while this transaction works in the demo sandbox. */
  get demo(): boolean {
    return this.demoDb !== null;
  }

  // --- who and why (the old app.user_id and app.reason settings)
  setActor(userId: string | null) {
    this.actor = userId;
  }
  setReason(reason: string | null) {
    this.reason = reason;
  }
  /** Announce a change to every open screen after commit (nothing is sent if the transaction fails). */
  notify(e: PendingEvent) {
    this.events.push(e);
  }

  // --- reading (inside the transaction's snapshot)
  findOne<T extends Doc = Doc>(name: string, filter: Filter<Doc> = {}, options: FindOptions = {}): Promise<T | null> {
    return this.col(name).findOne(filter, { ...options, session: this.session }) as Promise<T | null>;
  }
  find<T extends Doc = Doc>(name: string, filter: Filter<Doc> = {}, options: FindOptions = {}): Promise<T[]> {
    return this.col(name).find(filter, { ...options, session: this.session }).toArray() as unknown as Promise<T[]>;
  }
  count(name: string, filter: Filter<Doc> = {}): Promise<number> {
    return this.col(name).countDocuments(filter, { session: this.session });
  }

  /**
   * Waits for any other transaction holding the same named lock (it conflicts and the loser is retried). Use it when a
   * rule spans several documents, such as "at least one administrator must remain", where reading is not enough.
   */
  async lock(name: string): Promise<void> {
    const db = this.demoDb && name.startsWith('participant:') ? this.demoDb : this.db;
    await db.collection(LOCKS_COLLECTION).updateOne({ _id: name as never }, { $inc: { n: 1 } }, { session: this.session, upsert: true });
  }

  /**
   * The next number of a named counter (1, 2, 3 …), taken inside the transaction: if it is rolled back the number is not
   * used up, and once committed it is never given out again, even if the record that got it is later removed. Counters
   * named `participant:…` live in the demo sandbox in demo mode, like participant locks.
   */
  async nextNumber(name: string): Promise<number> {
    const db = this.demoDb && name.startsWith('participant:') ? this.demoDb : this.db;
    const doc = await db
      .collection(LOCKS_COLLECTION)
      .findOneAndUpdate({ _id: `counter:${name}` as never }, { $inc: { n: 1 } }, { session: this.session, upsert: true, returnDocument: 'after' });
    return (doc?.n as number) ?? 1;
  }

  // --- writing
  async insertOne(name: string, doc: Doc): Promise<void> {
    await this.col(name).insertOne(doc, { session: this.session });
    await this.auditChange(name, null, doc);
  }

  /**
   * Changes the first matching document; returns it as it is now, or null if nothing matched. With `upsert`, a
   * document is created from the filter and update when none matches.
   */
  async updateOne(name: string, filter: Filter<Doc>, update: UpdateFilter<Doc>, opts: { upsert?: boolean } = {}): Promise<Doc | null> {
    const col = this.col(name);
    const upsert = opts.upsert === true;
    if (!specOf(name).audit) return col.findOneAndUpdate(filter, update, { session: this.session, returnDocument: 'after', upsert });
    const before = await col.findOne(filter, { session: this.session });
    if (!before) {
      if (!upsert) return null;
      const created = await col.findOneAndUpdate(filter, update, { session: this.session, returnDocument: 'after', upsert: true });
      if (created) await this.auditChange(name, null, created);
      return created;
    }
    const after = await col.findOneAndUpdate({ _id: before._id }, update, { session: this.session, returnDocument: 'after' });
    if (after) await this.auditChange(name, before, after);
    return after;
  }

  /** Changes every matching document, each with its own audit entry. Returns how many matched. */
  async updateMany(name: string, filter: Filter<Doc>, update: UpdateFilter<Doc>): Promise<number> {
    const col = this.col(name);
    if (!specOf(name).audit) return (await col.updateMany(filter, update, { session: this.session })).matchedCount;
    const docs = await this.find(name, filter);
    for (const d of docs) await this.updateOne(name, { _id: d._id }, update);
    return docs.length;
  }

  /** Removes the first matching document; returns it, or null if nothing matched. */
  async deleteOne(name: string, filter: Filter<Doc>): Promise<Doc | null> {
    const before = await this.col(name).findOne(filter, { session: this.session });
    if (!before) return null;
    await this.col(name).deleteOne({ _id: before._id }, { session: this.session });
    await this.auditChange(name, before, null);
    return before;
  }

  async deleteMany(name: string, filter: Filter<Doc>): Promise<number> {
    const spec = specOf(name);
    if (!spec.audit) return (await this.col(name).deleteMany(filter, { session: this.session })).deletedCount;
    const docs = await this.find(name, filter);
    for (const d of docs) await this.deleteOne(name, { _id: d._id });
    return docs.length;
  }

  // --- audit
  private async auditChange(name: string, before: Doc | null, after: Doc | null): Promise<void> {
    const spec = specOf(name).audit;
    if (!spec) return;
    const changes = diffForAudit(spec, before, after);
    if (!changes.length) return;
    const action = !before ? 'INSERT' : !after ? 'DELETE' : 'UPDATE';
    await this.record(name, auditKey(spec, (after ?? before)!), action, changes);
  }

  /** Writes an audit entry of its own: sign-ins, setup links and other events that are not a plain field change. */
  async record(table: string, rowKey: string, action: string, changes: AuditChange[] = [], override: { actor?: string | null; reason?: string | null } = {}): Promise<void> {
    await (this.demoDb && SANDBOX_COLLECTIONS.has(table) ? this.demoDb : this.db).collection(AUDIT_COLLECTION).insertOne(
      {
        _id: new ObjectId(),
        at: new Date(),
        user_id: override.actor !== undefined ? override.actor : this.actor,
        table_name: table,
        row_key: rowKey,
        action,
        changes,
        reason: (override.reason !== undefined ? override.reason : this.reason) || null,
      },
      { session: this.session },
    );
  }
}

/**
 * Runs `fn` as one transaction. If another transaction touches the same documents at the same moment, MongoDB makes
 * one of them start over, so `fn` can run more than once: keep anything with outside effects (sending, logging)
 * out of it, and do slow pure work such as hashing a password before or inside, as you like.
 */
export async function withTransaction<T>(ctx: TxContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const session = getClient().startSession();
  let last: Tx | null = null;
  let result: T;
  const demoDb = (await demoActive()) ? getDemoDb() : null;
  try {
    // A retried attempt gets a fresh Tx, so only the committed attempt's events are published.
    result = (await session.withTransaction(() => fn((last = new Tx(session, getDb(), ctx.userId ?? null, ctx.reason ?? null, demoDb))), {
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    })) as T;
  } finally {
    await session.endSession();
  }
  const done = last as Tx | null;
  if (done?.events.length) void publishCommitted(done.events, done.actor).catch(() => {});
  return result;
}

/** What read-only code needs: satisfied by a transaction (its snapshot) and by `reader` (outside one). */
export type Reads = Pick<Tx, 'findOne' | 'find' | 'count'>;

/** Read-only access outside a transaction: nothing here can change data. */
const readCol = async (name: string) => ((await demoActive()) && SANDBOX_COLLECTIONS.has(name) ? getDemoDb() : getDb()).collection(name);

export const reader: Reads = {
  findOne: async <T extends Doc = Doc>(name: string, filter: Filter<Doc> = {}, options: FindOptions = {}) => (await readCol(name)).findOne(filter, options) as Promise<T | null>,
  find: async <T extends Doc = Doc>(name: string, filter: Filter<Doc> = {}, options: FindOptions = {}) => (await readCol(name)).find(filter, options).toArray() as unknown as Promise<T[]>,
  count: async (name: string, filter: Filter<Doc> = {}) => (await readCol(name)).countDocuments(filter),
};
