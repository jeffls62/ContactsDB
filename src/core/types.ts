import type { DB } from './db';
import { UserError } from './errors';

export interface TypeRow { id: number; name: string; sort: number; used: number }

export function listTypes(db: DB): TypeRow[] {
  return db.prepare('SELECT t.id, t.name, t.sort, (SELECT COUNT(*) FROM contact_types ct WHERE ct.type_id = t.id) AS used FROM types t ORDER BY t.sort, t.id').all() as TypeRow[];
}

export function addType(db: DB, name: string): number {
  const n = name.trim();
  if (!n) throw new UserError('Type name cannot be empty.');
  const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM types').get() as { s: number }).s;
  return Number(db.prepare('INSERT INTO types(name, sort) VALUES (?, ?)').run(n, sort).lastInsertRowid);
}

export function renameType(db: DB, id: number, name: string): void {
  const n = name.trim();
  if (!n) throw new UserError('Type name cannot be empty.');
  db.prepare('UPDATE types SET name = ? WHERE id = ?').run(n, id);
}

export function deleteType(db: DB, id: number): void {
  const used = (db.prepare('SELECT COUNT(*) AS n FROM contact_types WHERE type_id = ?').get(id) as { n: number }).n;
  if (used) throw new UserError(`This type is used by ${used} contact(s). Remove it from them first.`);
  db.prepare('DELETE FROM types WHERE id = ?').run(id);
}

export const typeName = (db: DB, id: number) => (db.prepare('SELECT name FROM types WHERE id = ?').get(id) as { name: string } | undefined)?.name ?? 'type';
