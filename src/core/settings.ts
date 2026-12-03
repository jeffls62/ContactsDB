import type { DB } from './db';
import { DEFAULT_PHONE_FORMAT, PHONE_FORMATS, type PhoneFormat } from './phone';
import { UserError } from './errors';

export interface Settings {
  phone_format: PhoneFormat;
  /** Sales reps and territories in use (Sales Rep field, territory table, rep filters and checks). */
  sales_territories: boolean;
}

export function getSetting(db: DB, key: string): string | undefined {
  return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;
}

export function getPhoneFormat(db: DB): PhoneFormat {
  const v = getSetting(db, 'phone_format');
  return PHONE_FORMATS.some((f) => f.value === v) ? (v as PhoneFormat) : DEFAULT_PHONE_FORMAT;
}

export function getSettings(db: DB): Settings {
  return { phone_format: getPhoneFormat(db), sales_territories: salesTerritoriesOn(db) };
}

export function salesTerritoriesOn(db: DB): boolean {
  return getSetting(db, 'sales_territories') === '1';
}

/** Turns sales reps and territories on or off. Nothing is deleted: turning it back on shows everything again. */
export function setSalesTerritories(db: DB, on: boolean): void {
  db.prepare("INSERT INTO settings(key, value) VALUES ('sales_territories', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(on ? '1' : '0');
}

export function setPhoneFormat(db: DB, format: PhoneFormat): void {
  if (!PHONE_FORMATS.some((f) => f.value === format)) throw new UserError(`Unknown phone format ${format}`);
  db.prepare("INSERT INTO settings(key, value) VALUES ('phone_format', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(format);
}
