// Undo / redo for every change made to the data during this session.
//
// How it works (the technique from sqlite.org's "Automatic Undo/Redo"): temporary triggers on
// every data table write the SQL that would reverse each change into a temporary undo_log table.
// One user action (one API call) becomes one step. Undoing a step runs its reversing SQL in reverse
// order; while that runs, the same triggers record the SQL to redo it.
//
// Everything is TEMP, so the history disappears when the app closes and is never saved in the file.
import type { DB } from './db';
import { DATA_TABLES } from './schema';

/** Where a change was made, so Undo/Redo can show it. */
export interface UndoFocus {
  tab: 'contacts' | 'export' | 'check' | 'lists' | 'settings';
  contactId?: number;
}

export interface UndoResult {
  label: string;
  focus: UndoFocus | null;
}

interface Step {
  label: string;
  focus: UndoFocus | null;
  from: number; // first undo_log.seq of the step
  to: number; // last undo_log.seq of the step
}

export interface UndoState {
  undo: string | null; // label of the step Undo would reverse
  redo: string | null;
  undoCount: number;
}

const MAX_STEPS = 200;

export class UndoHistory {
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];

  constructor(private db: DB, tables: readonly string[] = DATA_TABLES) {
    db.exec('CREATE TEMP TABLE IF NOT EXISTS undo_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, sql TEXT NOT NULL)');
    for (const table of tables) this.installTriggers(table);
  }

  private installTriggers(table: string) {
    const cols = (this.db.prepare(`PRAGMA main.table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    const q = (c: string) => `"${c}"`;
    const setOld = cols.map((c) => `'${q(c)}='||quote(old.${q(c)})`).join(`||','||`);
    const valuesOld = cols.map((c) => `quote(old.${q(c)})`).join(`||','||`);
    this.db.exec(`
      DROP TRIGGER IF EXISTS temp.undo_${table}_ins;
      DROP TRIGGER IF EXISTS temp.undo_${table}_upd;
      DROP TRIGGER IF EXISTS temp.undo_${table}_del;
      CREATE TEMP TRIGGER undo_${table}_ins AFTER INSERT ON main.${table} BEGIN
        INSERT INTO undo_log(sql) VALUES ('DELETE FROM ${table} WHERE rowid='||new.rowid);
      END;
      CREATE TEMP TRIGGER undo_${table}_upd AFTER UPDATE ON main.${table} BEGIN
        INSERT INTO undo_log(sql) VALUES ('UPDATE ${table} SET '||${setOld}||' WHERE rowid='||old.rowid);
      END;
      CREATE TEMP TRIGGER undo_${table}_del BEFORE DELETE ON main.${table} BEGIN
        INSERT INTO undo_log(sql) VALUES ('INSERT INTO ${table}(rowid,${cols.map(q).join(',')}) VALUES ('||old.rowid||','||${valuesOld}||')');
      END;`);
  }

  private lastSeq(): number {
    return (this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM undo_log').get() as { s: number }).s;
  }

  private drop(steps: Step[]) {
    const del = this.db.prepare('DELETE FROM undo_log WHERE seq BETWEEN ? AND ?');
    for (const s of steps) del.run(s.from, s.to);
  }

  /** Runs one user action as a single undoable step (all-or-nothing). */
  record<T>(label: string, fn: () => T, focus: UndoFocus | null | ((result: T) => UndoFocus) = null): T {
    const start = this.lastSeq();
    const result = this.db.transaction(fn)();
    const end = this.lastSeq();
    if (end > start) {
      this.undoStack.push({ label, focus: typeof focus === 'function' ? focus(result) : focus, from: start + 1, to: end });
      this.drop(this.redoStack);
      this.redoStack = [];
      if (this.undoStack.length > MAX_STEPS) this.drop(this.undoStack.splice(0, this.undoStack.length - MAX_STEPS));
    }
    return result;
  }

  /** Reverses the most recent step. Returns what was undone, or null if there is nothing to undo. */
  undo(): UndoResult | null {
    return this.replay(this.undoStack, this.redoStack);
  }

  redo(): UndoResult | null {
    return this.replay(this.redoStack, this.undoStack);
  }

  private replay(source: Step[], target: Step[]): UndoResult | null {
    const step = source.pop();
    if (!step) return null;
    try {
      this.db.transaction(() => {
        // Rows come back in reverse order, so a parent may be re-inserted after its children.
        this.db.pragma('defer_foreign_keys = ON');
        const start = this.lastSeq();
        const sqls = this.db.prepare('SELECT sql FROM undo_log WHERE seq BETWEEN ? AND ? ORDER BY seq DESC').all(step.from, step.to) as { sql: string }[];
        for (const { sql } of sqls) this.db.exec(sql);
        this.db.prepare('DELETE FROM undo_log WHERE seq BETWEEN ? AND ?').run(step.from, step.to);
        const end = this.lastSeq();
        if (end > start) target.push({ ...step, from: start + 1, to: end });
      })();
    } catch (err) {
      source.push(step); // leave history as it was
      throw err;
    }
    return { label: step.label, focus: step.focus };
  }

  state(): UndoState {
    return {
      undo: this.undoStack.at(-1)?.label ?? null,
      redo: this.redoStack.at(-1)?.label ?? null,
      undoCount: this.undoStack.length,
    };
  }

  /** Forget all history (e.g. after importing from Access, which cannot be undone). */
  clear(): void {
    this.db.exec('DELETE FROM undo_log');
    this.undoStack = [];
    this.redoStack = [];
  }
}
