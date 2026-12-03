import type { DB } from './db';
import { DEFAULT_PHONE_FORMAT, PHONE_FORMATS, type PhoneFormat } from './phone';
import { UserError } from './errors';

export interface Settings {
  phone_format: PhoneFormat;
}

export function getSetting(db: DB, key: string): string | undefined {
  return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;
}

export function getPhoneFormat(db: DB): PhoneFormat {
  const v = getSetting(db, 'phone_format');
  return PHONE_FORMATS.some((f) => f.value === v) ? (v as PhoneFormat) : DEFAULT_PHONE_FORMAT;
}

export function getSettings(db: DB): Settings {
  return { phone_format: getPhoneFormat(db) };
}

export function setPhoneFormat(db: DB, format: PhoneFormat): void {
  if (!PHONE_FORMATS.some((f) => f.value === format)) throw new UserError(`Unknown phone format ${format}`);
  db.prepare("INSERT INTO settings(key, value) VALUES ('phone_format', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(format);
}
